import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "../../shared/http/errors";
import {
  AuditLogModel,
  CountyModel,
  SchoolCategoryModel,
  SchoolIntegrationModel,
  SchoolModel,
  SchoolReviewModel,
  SubCountyModel,
  WardModel,
  enqueueMongoOutboxEvent,
  withMongoTransaction,
} from "../../shared/database/index";
import {
  canManageSchoolLocation,
  schoolRecordScopeFilter,
  type GovernmentPrincipal,
  type MachineIntegrationPrincipal,
} from "../../shared/auth/index";
import { hashIntegrationSecret } from "../integration/integration.service";
import type {
  CreateSchoolInput,
  SchoolProfileIngestion,
  SchoolListQuery,
  SchoolReviewDecision,
  UpdateSchoolInput,
} from "../../shared/contracts/index";
import { withIngestionReceipt } from "../../shared/database/ingestion";

type DbRecord = Record<string, unknown>;
type SchoolDocument = DbRecord & {
  _id: string;
  officialCode?: string | null;
  name: string;
  ownership: string;
  level: string;
  levels: string[];
  status: string;
  approvalStatus: string;
  categoryId?: string | null;
  countyId: string;
  subCountyId: string;
  wardId: string;
  location?: { type: "Point"; coordinates: number[] } | null;
  physicalAddress?: string | null;
  locality?: string | null;
  externalProfileUpdatedAt?: Date | null;
  instructionMode: string;
  registeredAt: Date;
  integrationSnapshot?: { status?: string; lastSuccessfulSyncAt?: Date | null };
  identifiers?: Array<{ issuer: string; identifierType: string; identifierValue: string; normalizedValue: string }>;
  createdAt: Date;
  updatedAt: Date;
};
type GeographyDocument = DbRecord & { _id: string; code: string; name: string; parentId?: string | null; isActive: boolean };
type Cursor = { createdAt: string; id: string };

function record(value: unknown): DbRecord {
  return typeof value === "object" && value !== null ? value as DbRecord : {};
}

function combine(filters: Record<string, unknown>[]): Record<string, unknown> {
  if (filters.length === 0) return {};
  if (filters.length === 1) return filters[0]!;
  return { $and: filters };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function decodeCursor(token: string): Cursor {
  try {
    const value: unknown = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
    if (typeof value === "object" && value !== null &&
      "createdAt" in value && typeof value.createdAt === "string" &&
      "id" in value && typeof value.id === "string" &&
      Number.isFinite(Date.parse(value.createdAt))) {
      return { createdAt: value.createdAt, id: value.id };
    }
  } catch {
    // Invalid cursor tokens are reported as a client error below.
  }
  throw new BadRequestException("Invalid school pagination cursor.");
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error as { code?: unknown }).code === 11000;
}

function schoolScope(actor: GovernmentPrincipal): Record<string, unknown> {
  return schoolRecordScopeFilter(actor.geographyScopes);
}

export class SchoolRegistryService {
  async create(input: CreateSchoolInput, actor: GovernmentPrincipal) {
    if (!canManageSchoolLocation(actor.geographyScopes, input)) {
      throw new ForbiddenException("The school location is outside the actor's assigned geography.");
    }

    const suppliedKey = input.eduCbeApiKey?.trim();
    let integrationCredential: { clientId: string; credentialHash: string } | null = null;
    if (suppliedKey) {
      const match = /^edm1\.(edm_[A-Za-z0-9_-]{24})\.([A-Za-z0-9_-]{43})$/.exec(suppliedKey);
      if (!match) throw new BadRequestException("EduCBE API key format is invalid.");
      integrationCredential = { clientId: match[1]!, credentialHash: await hashIntegrationSecret(match[2]!) };
    }

    try {
      const schoolId = randomUUID();
      await withMongoTransaction(async (session) => {
        await this.assertActiveGeography(input.countyId, input.subCountyId, input.wardId, session);
        if (input.categoryId) await this.assertActiveCategory(input.categoryId, session);
        await this.assertNoPossibleDuplicate(input.name, input.wardId, input.officialCode ?? null, undefined, session);

        const school = (await SchoolModel.create([{
          _id: schoolId,
          officialCode: input.officialCode ?? null,
          name: input.name,
          ownership: input.ownership,
          level: input.levels.length > 1 ? "COMBINED" : input.levels[0]!,
          levels: input.levels,
          status: "PENDING_VERIFICATION",
          approvalStatus: "DRAFT",
          categoryId: input.categoryId ?? null,
          countyId: input.countyId,
          subCountyId: input.subCountyId,
          wardId: input.wardId,
          ...(input.latitude !== undefined && input.longitude !== undefined
            ? { location: { type: "Point", coordinates: [input.longitude, input.latitude] } }
            : {}),
          physicalAddress: input.physicalAddress,
          locality: input.locality ?? null,
          instructionMode: input.instructionMode,
          registeredAt: new Date(),
          identifiers: input.identifiers.map((identifier) => ({
            ...identifier,
            normalizedValue: identifier.identifierValue.trim().toLocaleLowerCase("en"),
          })),
        }], { session }))[0];
        if (!school) throw new Error("School registration insert returned no record.");
        if (integrationCredential) {
          await SchoolIntegrationModel.create([{
            _id: randomUUID(),
            schoolId,
            schoolName: input.name,
            schoolScope: { countyId: input.countyId, subCountyId: input.subCountyId, wardId: input.wardId },
            schoolStatus: "PENDING_VERIFICATION",
            approvalStatus: "DRAFT",
            systemCode: "EDUCBE",
            clientId: integrationCredential.clientId,
            credentialHash: integrationCredential.credentialHash,
            credentialKeyId: "edm-key-" + randomUUID(),
            status: "PENDING_APPROVAL",
            scopes: ["school.profile.write", "attendance.write", "enrollment.write", "staff.write", "finance.write", "finance.transactions.write"],
          }], { session });
        }
        await this.writeAudit(session, actor, "school.registration.created", schoolId, {
          approvalStatus: "DRAFT",
          eduCbeIntegrationAttached: Boolean(integrationCredential),
        });
        return schoolId;
      });
      return this.getById(schoolId, actor);
    } catch (error: unknown) {
      if (isDuplicateKey(error)) {
        throw new ConflictException("A school with one of these registry identifiers or integration client IDs already exists.");
      }
      throw error;
    }
  }

  async ingestSchoolProfile(input: SchoolProfileIngestion, principal: MachineIntegrationPrincipal) {
    const claims = {
      integrationId: principal.integrationId,
      clientId: principal.clientId,
      schoolId: principal.schoolId,
      systemCode: principal.systemCode,
      scopes: principal.scopes,
    };
    return withIngestionReceipt(
      claims,
      "school.profile.write",
      "school.profile.v1",
      input.idempotencyKey,
      input,
      async (session) => {
        const raw = await SchoolModel.findOne({
          _id: principal.schoolId,
          status: "ACTIVE",
          approvalStatus: "APPROVED",
        }).session(session).lean().exec();
        if (!raw) throw new ForbiddenException("The approved school record for this integration is unavailable.");
        const school = raw as unknown as SchoolDocument;
        const reportedAt = new Date(input.reportedAt);
        const previousValue = school.externalProfileUpdatedAt;
        const previousTime = previousValue instanceof Date
          ? previousValue.getTime()
          : previousValue ? new Date(String(previousValue)).getTime() : Number.NEGATIVE_INFINITY;
        if (reportedAt.getTime() >= previousTime) {
          const set: Record<string, unknown> = {
            name: input.schoolName,
            physicalAddress: input.physicalAddress,
            locality: input.locality,
            externalProfileUpdatedAt: reportedAt,
          };
          if (input.latitude !== null && input.longitude !== null) {
            const coordinates = [input.longitude, input.latitude];
            if (!await this.isLocationInsideWard(school.wardId, coordinates, session)) {
              throw new BadRequestException("EduCBE school GPS coordinates are outside the approved ward boundary.");
            }
            set.location = { type: "Point", coordinates };
          }
          const update = await SchoolModel.updateOne(
            { _id: school._id, status: "ACTIVE", approvalStatus: "APPROVED" },
            { $set: set },
            { session },
          ).exec();
          if (update.matchedCount !== 1) throw new ConflictException("The approved school changed while its EduCBE profile was syncing.");
          await AuditLogModel.create([{
            _id: randomUUID(),
            actorUserId: "integration:" + principal.clientId,
            action: "school.profile.synced",
            resourceType: "school",
            resourceId: school._id,
            outcome: "SUCCESS",
            details: { sourceSystem: principal.systemCode, sourceRecordId: input.sourceRecordId, reportedAt: input.reportedAt },
          }], { session });
        }
        return { resourceType: "school", resourceId: principal.schoolId };
      },
    );
  }

  async list(query: SchoolListQuery, actor: GovernmentPrincipal): Promise<{
    items: Array<Record<string, unknown>>;
    nextCursor: string | null;
    limit: number;
  }> {
    const filters: Record<string, unknown>[] = [schoolScope(actor)];
    if (query.approvalStatus) filters.push({ approvalStatus: query.approvalStatus });
    if (query.operationalStatus) filters.push({ status: query.operationalStatus });
    if (query.ownership) filters.push({ ownership: query.ownership });
    if (query.instructionMode) filters.push({ instructionMode: query.instructionMode });
    if (query.countyId) filters.push({ countyId: query.countyId });
    if (query.subCountyId) filters.push({ subCountyId: query.subCountyId });
    if (query.wardId) filters.push({ wardId: query.wardId });
    if (query.level) {
      if (query.level === "COMBINED") filters.push({ level: "COMBINED" });
      else if (query.level === "SECONDARY") filters.push({ $or: [
        { level: { $in: ["SECONDARY", "JUNIOR_SECONDARY", "SENIOR_SECONDARY"] } },
        { levels: { $in: ["JUNIOR_SECONDARY", "SENIOR_SECONDARY"] } },
      ] });
      else filters.push({ $or: [{ level: query.level }, { levels: query.level }] });
    }
    if (query.search) {
      const search = new RegExp(escapeRegex(query.search), "i");
      filters.push({ $or: [{ name: search }, { officialCode: search }] });
    }
    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      filters.push({ $or: [
        { createdAt: { $lt: new Date(cursor.createdAt) } },
        { createdAt: new Date(cursor.createdAt), _id: { $lt: cursor.id } },
      ] });
    }

    const rows = await SchoolModel.find(combine(filters)).sort({ createdAt: -1, _id: -1 })
      .limit(query.limit + 1).lean().exec();
    const hasMore = rows.length > query.limit;
    const page = (hasMore ? rows.slice(0, query.limit) : rows) as unknown as SchoolDocument[];
    const last = page.at(-1);
    return {
      items: await this.formatSchools(page),
      nextCursor: hasMore && last
        ? Buffer.from(JSON.stringify({ createdAt: last.createdAt.toISOString(), id: last._id }), "utf8").toString("base64url")
        : null,
      limit: query.limit,
    };
  }

  async getById(id: string, actor: GovernmentPrincipal) {
    const school = await this.findScopedSchool(id, actor);
    return (await this.formatSchools([school]))[0]!;
  }

  async update(id: string, input: UpdateSchoolInput, actor: GovernmentPrincipal) {
    const suppliedKey = input.eduCbeApiKey?.trim();
    let integrationCredential: { clientId: string; credentialHash: string } | null = null;
    if (suppliedKey) {
      const match = /^edm1\.(edm_[A-Za-z0-9_-]{24})\.([A-Za-z0-9_-]{43})$/.exec(suppliedKey);
      if (!match) throw new BadRequestException("EduCBE API key format is invalid.");
      integrationCredential = { clientId: match[1]!, credentialHash: await hashIntegrationSecret(match[2]!) };
    }

    try {
      await withMongoTransaction(async (session) => {
        const existing = await this.findScopedSchool(id, actor, session);
        if (!(["DRAFT", "REJECTED"] as string[]).includes(existing.approvalStatus)) {
          throw new ConflictException("Only draft or rejected school registrations can be edited.");
        }

        const location = {
          countyId: input.countyId ?? existing.countyId,
          subCountyId: input.subCountyId ?? existing.subCountyId,
          wardId: input.wardId ?? existing.wardId,
        };
        if (!canManageSchoolLocation(actor.geographyScopes, location)) {
          throw new ForbiddenException("The school location is outside the actor's assigned geography.");
        }
        if ("countyId" in input || "subCountyId" in input || "wardId" in input) {
          await this.assertActiveGeography(location.countyId, location.subCountyId, location.wardId, session);
        }
        if (input.categoryId) await this.assertActiveCategory(input.categoryId, session);

        const inputRecord = input as unknown as Record<string, unknown>;
        const name = typeof input.name === "string" ? input.name : existing.name;
        const officialCode = Object.prototype.hasOwnProperty.call(inputRecord, "officialCode")
          ? (input.officialCode ?? null)
          : (existing.officialCode ?? null);
        await this.assertNoPossibleDuplicate(name, location.wardId, officialCode, id, session);

        const hasLatitude = Object.prototype.hasOwnProperty.call(inputRecord, "latitude");
        const hasLongitude = Object.prototype.hasOwnProperty.call(inputRecord, "longitude");
        if (hasLatitude !== hasLongitude) throw new BadRequestException("Latitude and longitude must be updated together.");
        if (hasLatitude && ((input.latitude ?? null) === null) !== ((input.longitude ?? null) === null)) {
          throw new BadRequestException("Latitude and longitude must be updated together.");
        }

        const set: Record<string, unknown> = {};
        for (const key of ["officialCode", "name", "ownership", "instructionMode", "categoryId", "countyId", "subCountyId", "wardId", "physicalAddress", "locality"] as const) {
          if (Object.prototype.hasOwnProperty.call(inputRecord, key)) set[key] = inputRecord[key] ?? null;
        }
        if (input.levels) {
          set.levels = input.levels;
          set.level = input.levels.length > 1 ? "COMBINED" : input.levels[0]!;
        }
        if (hasLatitude && hasLongitude) {
          set.location = input.latitude == null || input.longitude == null
            ? null
            : { type: "Point", coordinates: [input.longitude, input.latitude] };
        }
        if (input.identifiers) {
          set.identifiers = input.identifiers.map((identifier) => ({
            ...identifier,
            normalizedValue: identifier.identifierValue.trim().toLocaleLowerCase("en"),
          }));
        }
        if (existing.approvalStatus === "REJECTED") {
          Object.assign(set, {
            approvalStatus: "DRAFT", submittedAt: null, reviewedAt: null,
            reviewedBy: null, approvedAt: null, approvedBy: null,
          });
        }
        if (Object.keys(set).length) {
          const result = await SchoolModel.updateOne(
            { _id: id, approvalStatus: existing.approvalStatus },
            { $set: set },
            { session },
          ).exec();
          if (result.matchedCount !== 1) throw new ConflictException("School registration changed while it was being edited; reload and try again.");
        }
        if (integrationCredential) {
          const integration = await SchoolIntegrationModel.findOne({ schoolId: id, systemCode: "EDUCBE" }).session(session).lean().exec();
          const nextApprovalStatus = existing.approvalStatus === "REJECTED" ? "DRAFT" : existing.approvalStatus;
          const integrationValues = {
            schoolName: name,
            schoolScope: location,
            schoolStatus: existing.status,
            approvalStatus: nextApprovalStatus,
            systemCode: "EDUCBE",
            clientId: integrationCredential.clientId,
            credentialHash: integrationCredential.credentialHash,
            credentialKeyId: "edm-key-" + randomUUID(),
            status: "PENDING_APPROVAL",
            scopes: ["school.profile.write", "attendance.write", "enrollment.write", "staff.write", "finance.write", "finance.transactions.write"],
          };
          if (integration) {
            await SchoolIntegrationModel.updateOne({ _id: String(record(integration)._id) }, { $set: integrationValues }, { session }).exec();
          } else {
            await SchoolIntegrationModel.create([{ _id: randomUUID(), schoolId: id, ...integrationValues }], { session });
          }
        }
        await this.writeAudit(session, actor, "school.registration.updated", id, { approvalStatus: existing.approvalStatus });
        return id;
      });
      return this.getById(id, actor);
    } catch (error: unknown) {
      if (isDuplicateKey(error)) throw new ConflictException("A school with one of these registry identifiers already exists.");
      throw error;
    }
  }

  async submitForApproval(id: string, actor: GovernmentPrincipal) {
    await withMongoTransaction(async (session) => {
      const school = await this.findScopedSchool(id, actor, session);
      if (!(["DRAFT", "REJECTED"] as string[]).includes(school.approvalStatus)) {
        throw new ConflictException("Only draft or rejected registrations can be submitted.");
      }
      if (!school.physicalAddress || school.physicalAddress.trim().length < 5 ||
        school.instructionMode === "NOT_RECORDED" || !school.levels.length || !school.location) {
        throw new BadRequestException("Address, active geography, operating mode, school level, and an in-ward GPS coordinate are required before review.");
      }
      await this.assertActiveGeography(school.countyId, school.subCountyId, school.wardId, session);
      if (!await this.isLocationInsideWard(school.wardId, school.location.coordinates, session)) {
        throw new BadRequestException("School GPS coordinates are outside the active ward boundary.");
      }
      await SchoolModel.updateOne({ _id: id, approvalStatus: school.approvalStatus }, { $set: {
        approvalStatus: "PENDING_REVIEW", status: "PENDING_VERIFICATION", submittedAt: new Date(),
        reviewedAt: null, reviewedBy: null, approvedAt: null, approvedBy: null,
      } }, { session }).exec();
      const reviewId = await this.writeReview(session, id, actor, school.approvalStatus, "PENDING_REVIEW", "SUBMITTED", null);
      await enqueueMongoOutboxEvent(session, {
        aggregateType: "SCHOOL", aggregateId: id, eventType: "school.registration.submitted.v1", eventVersion: 1,
        idempotencyKey: "school-review:" + reviewId, sourceSystem: "school-registry", sourceSchoolId: id,
        correlationId: reviewId, payload: { schoolId: id, approvalStatus: "PENDING_REVIEW" },
      });
      await this.writeAudit(session, actor, "school.registration.submitted", id, {});
      return id;
    });
    return this.getById(id, actor);
  }

  async approve(id: string, decision: SchoolReviewDecision, actor: GovernmentPrincipal) {
    return this.review(id, decision, actor, "APPROVED");
  }

  async reject(id: string, decision: SchoolReviewDecision, actor: GovernmentPrincipal) {
    return this.review(id, decision, actor, "REJECTED");
  }

  private async review(
    id: string,
    decision: SchoolReviewDecision,
    actor: GovernmentPrincipal,
    nextStatus: "APPROVED" | "REJECTED",
  ) {
    await withMongoTransaction(async (session) => {
      const school = await this.findScopedSchool(id, actor, session);
      if (school.approvalStatus !== "PENDING_REVIEW") {
        throw new ConflictException("Only registrations awaiting review can be approved or rejected.");
      }
      await this.assertActiveGeography(school.countyId, school.subCountyId, school.wardId, session);
      if (nextStatus === "APPROVED" && (!school.location ||
        !await this.isLocationInsideWard(school.wardId, school.location.coordinates, session))) {
        throw new BadRequestException("School GPS coordinates are outside the active ward boundary.");
      }
      const now = new Date();
      const update = await SchoolModel.updateOne({ _id: id, approvalStatus: "PENDING_REVIEW" }, { $set: {
        approvalStatus: nextStatus,
        status: nextStatus === "APPROVED" ? "ACTIVE" : "PENDING_VERIFICATION",
        reviewedAt: now,
        reviewedBy: actor.userId,
        approvedAt: nextStatus === "APPROVED" ? now : null,
        approvedBy: nextStatus === "APPROVED" ? actor.userId : null,
      } }, { session }).exec();
      if (update.matchedCount !== 1) throw new ConflictException("School registration changed while it was under review.");
      if (nextStatus === "APPROVED") {
        await SchoolIntegrationModel.updateMany(
          { schoolId: id, systemCode: "EDUCBE", status: "PENDING_APPROVAL" },
          { $set: {
            status: "ACTIVE",
            schoolStatus: "ACTIVE",
            approvalStatus: "APPROVED",
            approvedBy: actor.userId,
            approvedAt: now,
          } },
          { session },
        ).exec();
      }
      const action = nextStatus === "APPROVED" ? "APPROVED" : "REJECTED";
      const reviewId = await this.writeReview(session, id, actor, "PENDING_REVIEW", nextStatus, action, decision.reason);
      await enqueueMongoOutboxEvent(session, {
        aggregateType: "SCHOOL", aggregateId: id,
        eventType: "school.registration." + nextStatus.toLowerCase() + ".v1", eventVersion: 1,
        idempotencyKey: "school-review:" + reviewId, sourceSystem: "school-registry", sourceSchoolId: id,
        correlationId: reviewId, payload: { schoolId: id, approvalStatus: nextStatus },
      });
      await this.writeAudit(session, actor, "school.registration." + nextStatus.toLowerCase(), id, { reason: decision.reason });
      return id;
    });
    return this.getById(id, actor);
  }

  private async findScopedSchool(id: string, actor: GovernmentPrincipal, session?: import("mongoose").ClientSession): Promise<SchoolDocument> {
    const raw = await SchoolModel.findOne(combine([{ _id: id }, schoolScope(actor)])).session(session ?? null).lean().exec();
    if (!raw) throw new NotFoundException("School was not found in the actor's assigned geography.");
    return raw as unknown as SchoolDocument;
  }

  private async assertActiveGeography(countyId: string, subCountyId: string, wardId: string, session?: import("mongoose").ClientSession): Promise<void> {
    const county = await CountyModel.findOne({ _id: countyId, isActive: true }).session(session ?? null).lean().exec();
    const subCounty = await SubCountyModel.findOne({ _id: subCountyId, parentId: countyId, isActive: true }).session(session ?? null).lean().exec();
    const ward = await WardModel.findOne({ _id: wardId, parentId: subCountyId, isActive: true }).session(session ?? null).lean().exec();
    if (!county || !subCounty || !ward) {
      throw new BadRequestException("Select an active county, sub-county, and ward from the approved geography registry.");
    }
  }

  private async assertActiveCategory(categoryId: string, session?: import("mongoose").ClientSession): Promise<void> {
    const category = await SchoolCategoryModel.findOne({ _id: categoryId, isActive: true }).session(session ?? null).lean().exec();
    if (!category) throw new BadRequestException("Selected school category is not active.");
  }

  private async assertNoPossibleDuplicate(
    name: string,
    wardId: string,
    officialCode: string | null,
    excludeId?: string,
    session?: import("mongoose").ClientSession,
  ): Promise<void> {
    const codeFilter: Record<string, unknown> = officialCode === null ? {} : { officialCode: null };
    const candidate = await SchoolModel.findOne({
      wardId,
      name: new RegExp("^" + escapeRegex(name.trim()) + "$", "i"),
      status: { $nin: ["CLOSED", "ARCHIVED"] },
      _id: excludeId ? { $ne: excludeId } : { $exists: true },
      ...codeFilter,
    }).session(session ?? null).select("_id").lean().exec();
    if (candidate) {
      throw new ConflictException("A school with this name already exists in the selected ward; verify it before creating another record.");
    }
  }

  private async isLocationInsideWard(wardId: string, coordinates: number[], session?: import("mongoose").ClientSession): Promise<boolean> {
    const geometry = { type: "Point", coordinates };
    const ward = await WardModel.findOne({
      _id: wardId,
      isActive: true,
      geometry: { $geoIntersects: { $geometry: geometry } },
    }).session(session ?? null).select("_id").lean().exec();
    return Boolean(ward);
  }

  private async writeReview(
    session: import("mongoose").ClientSession,
    schoolId: string,
    actor: GovernmentPrincipal,
    previousStatus: string,
    newStatus: string,
    action: "SUBMITTED" | "APPROVED" | "REJECTED",
    reason: string | null,
  ): Promise<string> {
    const reviewId = randomUUID();
    await SchoolReviewModel.create([{
      _id: reviewId, schoolId, action, previousStatus, newStatus, actorUserId: actor.userId, reason,
    }], { session });
    return reviewId;
  }

  private async writeAudit(
    session: import("mongoose").ClientSession,
    actor: GovernmentPrincipal,
    action: string,
    schoolId: string,
    details: Record<string, unknown>,
  ): Promise<void> {
    await AuditLogModel.create([{
      _id: randomUUID(), actorUserId: actor.userId, action, resourceType: "school", resourceId: schoolId,
      outcome: "SUCCESS", details,
    }], { session });
  }

  private async formatSchools(schools: SchoolDocument[]) {
    if (!schools.length) return [];
    const ids = schools.map((school) => school._id);
    const [counties, subCounties, wards, reviews, integrations] = await Promise.all([
      CountyModel.find({ _id: { $in: [...new Set(schools.map((school) => school.countyId))] } }).lean().exec(),
      SubCountyModel.find({ _id: { $in: [...new Set(schools.map((school) => school.subCountyId))] } }).lean().exec(),
      WardModel.find({ _id: { $in: [...new Set(schools.map((school) => school.wardId))] } }).lean().exec(),
      SchoolReviewModel.aggregate([
        { $match: { schoolId: { $in: ids } } }, { $sort: { createdAt: -1, _id: -1 } },
        { $group: { _id: "$schoolId", action: { $first: "$action" }, reason: { $first: "$reason" }, createdAt: { $first: "$createdAt" } } },
      ]).exec(),
      SchoolIntegrationModel.find({ schoolId: { $in: ids } }).sort({ createdAt: -1, _id: -1 }).lean().exec(),
    ]);
    const countyById = new Map((counties as unknown as GeographyDocument[]).map((item) => [item._id, item.name]));
    const subCountyById = new Map((subCounties as unknown as GeographyDocument[]).map((item) => [item._id, item.name]));
    const wardById = new Map((wards as unknown as GeographyDocument[]).map((item) => [item._id, item.name]));
    const reviewBySchool = new Map<string, DbRecord>();
    for (const review of reviews) reviewBySchool.set(String(record(review)._id), record(review));
    const integrationBySchool = new Map<string, DbRecord>();
    for (const integration of integrations) {
      const row = record(integration);
      const schoolId = String(row.schoolId ?? "");
      if (!integrationBySchool.has(schoolId)) integrationBySchool.set(schoolId, row);
    }

    return schools.map((school) => {
      const review = reviewBySchool.get(school._id);
      const integration = integrationBySchool.get(school._id);
      const coordinates = school.location?.coordinates;
      return {
        id: school._id,
        officialCode: school.officialCode ?? null,
        name: school.name,
        ownership: school.ownership,
        level: school.level,
        levels: school.levels ?? [],
        operationalStatus: school.status,
        approvalStatus: school.approvalStatus,
        lastReviewAction: typeof review?.action === "string" ? review.action : null,
        lastReviewReason: typeof review?.reason === "string" ? review.reason : null,
        lastReviewedAt: review?.createdAt instanceof Date ? review.createdAt : null,
        categoryId: school.categoryId ?? null,
        countyId: school.countyId,
        subCountyId: school.subCountyId,
        wardId: school.wardId,
        countyName: countyById.get(school.countyId) ?? null,
        subCountyName: subCountyById.get(school.subCountyId) ?? null,
        wardName: wardById.get(school.wardId) ?? null,
        physicalAddress: school.physicalAddress ?? null,
        locality: school.locality ?? null,
        instructionMode: school.instructionMode,
        latitude: coordinates ? Number(coordinates[1]) : null,
        longitude: coordinates ? Number(coordinates[0]) : null,
        registeredAt: school.registeredAt,
        lastSuccessfulSyncAt: school.integrationSnapshot?.lastSuccessfulSyncAt ?? null,
        integrationStatus: String(integration?.status ?? school.integrationSnapshot?.status ?? "NOT_CONNECTED"),
        createdAt: school.createdAt,
        updatedAt: school.updatedAt,
      };
    });
  }
}
