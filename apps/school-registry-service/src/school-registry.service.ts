import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Pool, type PoolClient } from "pg";
import {
  canManageSchoolLocation,
  schoolScopePredicate,
  type GovernmentPrincipal,
} from "@edumonitor/auth";
import { enqueueOutboxEvent } from "@edumonitor/messaging";
import type {
  CreateSchoolInput,
  SchoolListQuery,
  SchoolReviewDecision,
  UpdateSchoolInput,
} from "@edumonitor/contracts";

type SchoolRow = {
  id: string;
  officialCode: string | null;
  name: string;
  ownership: string;
  level: string;
  levels: string[];
  operationalStatus: string;
  approvalStatus: string;
  lastReviewAction: string | null;
  lastReviewReason: string | null;
  lastReviewedAt: Date | null;
  categoryId: string | null;
  countyId: string;
  subCountyId: string;
  wardId: string;
  countyName: string | null;
  subCountyName: string | null;
  wardName: string | null;
  physicalAddress: string | null;
  locality: string | null;
  instructionMode: string;
  latitude: number | null;
  longitude: number | null;
  registeredAt: Date;
  lastSuccessfulSyncAt: Date | null;
  integrationStatus: string;
  createdAt: Date;
  updatedAt: Date;
};

type Cursor = {
  createdAt: string;
  id: string;
};

type ExistingSchool = {
  id: string;
  status: string;
  approvalStatus: string;
  countyId: string;
  subCountyId: string;
  wardId: string;
  latitude: number | null;
  longitude: number | null;
};

const SCHOOL_SELECT = [
  "SELECT s.id, s.official_code AS \"officialCode\", s.name, s.ownership, s.level,",
  "COALESCE(array_agg(DISTINCT sl.level_code) FILTER (WHERE sl.level_code IS NOT NULL), '{}') AS levels,",
  "s.status AS \"operationalStatus\", s.approval_status AS \"approvalStatus\", s.category_id AS \"categoryId\",",
  "lastReview.action AS \"lastReviewAction\", lastReview.reason AS \"lastReviewReason\", lastReview.created_at AS \"lastReviewedAt\",",
  "s.county_id AS \"countyId\", s.sub_county_id AS \"subCountyId\", s.ward_id AS \"wardId\",",
  "gc.name AS \"countyName\", gsc.name AS \"subCountyName\", gw.name AS \"wardName\",",
  "s.physical_address AS \"physicalAddress\", s.locality, s.instruction_mode AS \"instructionMode\",",
  "ST_Y(s.location::geometry) AS latitude, ST_X(s.location::geometry) AS longitude,",
  "s.registered_at AS \"registeredAt\", integration.last_successful_sync_at AS \"lastSuccessfulSyncAt\",",
  "COALESCE(integration.integration_status, 'NOT_CONNECTED') AS \"integrationStatus\",",
  "s.created_at AS \"createdAt\", s.updated_at AS \"updatedAt\"",
  "FROM registry.schools s",
  "LEFT JOIN geo.counties gc ON gc.id = s.county_id",
  "LEFT JOIN geo.sub_counties gsc ON gsc.id = s.sub_county_id",
  "LEFT JOIN geo.wards gw ON gw.id = s.ward_id",
  "LEFT JOIN LATERAL (SELECT r.action, r.reason, r.created_at FROM registry.school_registration_reviews r WHERE r.school_id = s.id ORDER BY r.created_at DESC, r.id DESC LIMIT 1) lastReview ON true",
  "LEFT JOIN registry.school_levels sl ON sl.school_id = s.id",
  "LEFT JOIN registry.school_integration_snapshots integration ON integration.school_id = s.id",
].join(" ");

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error as { code?: unknown }).code === "23505";
}

function decodeCursor(token: string): Cursor {
  try {
    const value: unknown = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
    if (
      typeof value === "object" && value !== null &&
      "createdAt" in value && typeof value.createdAt === "string" &&
      "id" in value && typeof value.id === "string"
    ) {
      return { createdAt: value.createdAt, id: value.id };
    }
  } catch {
    // A malformed cursor is handled as a client error below.
  }
  throw new BadRequestException("Invalid school pagination cursor.");
}

@Injectable()
export class SchoolRegistryService {
  constructor(private readonly pool: Pool) {}

  async create(input: CreateSchoolInput, actor: GovernmentPrincipal): Promise<SchoolRow> {
    if (!canManageSchoolLocation(actor.geographyScopes, input)) {
      throw new ForbiddenException("The school location is outside the actor's assigned geography.");
    }

    return this.transaction(async (client) => {
      await this.assertActiveGeography(client, input.countyId, input.subCountyId, input.wardId);
      await this.assertNoPossibleDuplicate(client, input.name, input.wardId, input.officialCode ?? null);
      if (input.categoryId) await this.assertActiveCategory(client, input.categoryId);
      const primaryLevel = input.levels.length > 1 ? "COMBINED" : input.levels[0]!;
      const inserted = await client.query<{ id: string }>(
        "INSERT INTO registry.schools " +
          "(official_code, name, ownership, level, category_id, county_id, sub_county_id, ward_id, " +
          "location, physical_address, locality, instruction_mode, status, approval_status, registered_at) " +
          "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, " +
          "CASE WHEN $9::double precision IS NULL THEN NULL " +
          "ELSE ST_SetSRID(ST_MakePoint($10::double precision, $9::double precision), 4326)::geography END, " +
          "$11, $12, $13, 'PENDING_VERIFICATION', 'DRAFT', now()) RETURNING id",
        [
          input.officialCode ?? null,
          input.name,
          input.ownership,
          primaryLevel,
          input.categoryId ?? null,
          input.countyId,
          input.subCountyId,
          input.wardId,
          input.latitude ?? null,
          input.longitude ?? null,
          input.physicalAddress,
          input.locality ?? null,
          input.instructionMode,
        ],
      );
      const schoolId = inserted.rows[0]?.id;
      if (!schoolId) throw new Error("School registration insert returned no ID.");

      await client.query(
        "INSERT INTO registry.school_levels (school_id, level_code) SELECT $1, level_items.level_code FROM unnest($2::text[]) AS level_items(level_code)",
        [schoolId, input.levels],
      );
      await this.insertIdentifiers(client, schoolId, input.identifiers);
      await this.writeAudit(client, actor, "school.registration.created", schoolId, { approvalStatus: "DRAFT" });
      return this.getByIdWithClient(client, schoolId, actor);
    }).catch((error: unknown) => {
      if (isUniqueViolation(error)) {
        throw new ConflictException("A school with one of these registry identifiers already exists.");
      }
      throw error;
    });
  }

  async list(query: SchoolListQuery, actor: GovernmentPrincipal): Promise<{
    items: SchoolRow[];
    nextCursor: string | null;
    limit: number;
  }> {
    const scope = schoolScopePredicate("s", actor.geographyScopes);
    const values: (string | number | null)[] = [...scope.values];
    const where = [scope.sql];

    const filters: Array<[string | undefined, string]> = [
      [query.approvalStatus, "s.approval_status ="],
      [query.operationalStatus, "s.status ="],
      [query.ownership, "s.ownership ="],
      [query.instructionMode, "s.instruction_mode ="],
      [query.countyId, "s.county_id ="],
      [query.subCountyId, "s.sub_county_id ="],
      [query.wardId, "s.ward_id ="],
    ];
    for (const [value, expression] of filters) {
      if (value !== undefined) {
        values.push(value);
        where.push(expression + " $" + values.length);
      }
    }
    if (query.level) {
      values.push(query.level);
      const parameter = "$" + values.length;
      if (query.level === "COMBINED") {
        where.push("s.level = " + parameter);
      } else if (query.level === "SECONDARY") {
        where.push(
          "(s.level IN ('SECONDARY', 'JUNIOR_SECONDARY', 'SENIOR_SECONDARY') OR " +
          "EXISTS (SELECT 1 FROM registry.school_levels level_filter WHERE level_filter.school_id = s.id " +
          "AND level_filter.level_code IN ('JUNIOR_SECONDARY', 'SENIOR_SECONDARY')))",
        );
      } else {
        where.push(
          "(s.level = " + parameter + " OR EXISTS (SELECT 1 FROM registry.school_levels level_filter " +
          "WHERE level_filter.school_id = s.id AND level_filter.level_code = " + parameter + "))",
        );
      }
    }
    if (query.search) {
      values.push("%" + query.search.replace(/[\\%_]/g, "\\$&") + "%");
      where.push("(s.name ILIKE $" + values.length + " ESCAPE E'\\\\' OR s.official_code ILIKE $" + values.length + " ESCAPE E'\\\\')");
    }

    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      values.push(cursor.createdAt, cursor.id);
      where.push("(s.created_at < $" + (values.length - 1) + " OR (s.created_at = $" + (values.length - 1) + " AND s.id < $" + values.length + "))");
    }

    values.push(query.limit + 1);
    const result = await this.pool.query<SchoolRow>(
      SCHOOL_SELECT + " WHERE " + where.map((item) => "(" + item + ")").join(" AND ") +
        " GROUP BY s.id, gc.name, gsc.name, gw.name, lastReview.action, lastReview.reason, lastReview.created_at, integration.last_successful_sync_at, integration.integration_status" +
        " ORDER BY s.created_at DESC, s.id DESC LIMIT $" + values.length,
      values,
    );

    const hasMore = result.rows.length > query.limit;
    const items = hasMore ? result.rows.slice(0, query.limit) : result.rows;
    const last = items.at(-1);
    const nextCursor = hasMore && last
      ? Buffer.from(JSON.stringify({ createdAt: last.createdAt.toISOString(), id: last.id }), "utf8").toString("base64url")
      : null;
    return { items, nextCursor, limit: query.limit };
  }

  async getById(id: string, actor: GovernmentPrincipal): Promise<SchoolRow> {
    return this.getByIdWithClient(this.pool, id, actor);
  }

  async update(id: string, input: UpdateSchoolInput, actor: GovernmentPrincipal): Promise<SchoolRow> {
    return this.transaction(async (client) => {
      const existing = await this.getExisting(client, id, actor, true);
      if (!["DRAFT", "REJECTED"].includes(existing.approvalStatus)) {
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
        await this.assertActiveGeography(client, location.countyId, location.subCountyId, location.wardId);
      }
      if (input.categoryId) await this.assertActiveCategory(client, input.categoryId);
      const current = await client.query<{ name: string; officialCode: string | null }>(
        "SELECT name, official_code AS \"officialCode\" FROM registry.schools WHERE id = $1",
        [id],
      );
      const nameForDuplicateCheck = input.name ?? current.rows[0]?.name;
      const codeForDuplicateCheck = Object.prototype.hasOwnProperty.call(input, "officialCode")
        ? input.officialCode ?? null
        : current.rows[0]?.officialCode ?? null;
      if (nameForDuplicateCheck) {
        await this.assertNoPossibleDuplicate(client, nameForDuplicateCheck, location.wardId, codeForDuplicateCheck, id);
      }

      const latitude = "latitude" in input ? input.latitude ?? null : existing.latitude;
      const longitude = "longitude" in input ? input.longitude ?? null : existing.longitude;
      if ((latitude === null) !== (longitude === null)) {
        throw new BadRequestException("Latitude and longitude must be updated together.");
      }

      const columns: Record<string, string> = {
        officialCode: "official_code",
        name: "name",
        ownership: "ownership",
        instructionMode: "instruction_mode",
        categoryId: "category_id",
        countyId: "county_id",
        subCountyId: "sub_county_id",
        wardId: "ward_id",
        physicalAddress: "physical_address",
        locality: "locality",
      };
      const values: unknown[] = [];
      const assignments: string[] = [];
      const inputRecord = input as unknown as Record<string, unknown>;
      for (const [key, column] of Object.entries(columns)) {
        if (Object.prototype.hasOwnProperty.call(inputRecord, key)) {
          values.push(inputRecord[key] ?? null);
          assignments.push(column + " = $" + values.length);
        }
      }

      if ("latitude" in input || "longitude" in input) {
        values.push(longitude, latitude);
        const lonParameter = values.length - 1;
        const latParameter = values.length;
        assignments.push(
          "location = CASE WHEN $" + latParameter + "::double precision IS NULL THEN NULL " +
          "ELSE ST_SetSRID(ST_MakePoint($" + lonParameter + "::double precision, $" + latParameter + "::double precision), 4326)::geography END",
        );
      }

      if (input.levels) {
        values.push(input.levels.length > 1 ? "COMBINED" : input.levels[0]!);
        assignments.push("level = $" + values.length);
      }
      if (assignments.length) {
        values.push(id);
        const idParameter = values.length;
        const scope = schoolScopePredicate("s", actor.geographyScopes, idParameter + 1);
        values.push(...scope.values);
        await client.query(
          "UPDATE registry.schools s SET " + assignments.join(", ") +
            ", approval_status = CASE WHEN s.approval_status = 'REJECTED' THEN 'DRAFT' ELSE s.approval_status END" +
            ", submitted_at = CASE WHEN s.approval_status = 'REJECTED' THEN NULL ELSE s.submitted_at END" +
            ", reviewed_at = CASE WHEN s.approval_status = 'REJECTED' THEN NULL ELSE s.reviewed_at END" +
            ", reviewed_by = CASE WHEN s.approval_status = 'REJECTED' THEN NULL ELSE s.reviewed_by END" +
            ", approved_at = CASE WHEN s.approval_status = 'REJECTED' THEN NULL ELSE s.approved_at END" +
            ", approved_by = CASE WHEN s.approval_status = 'REJECTED' THEN NULL ELSE s.approved_by END" +
            ", updated_at = now() WHERE s.id = $" + idParameter + " AND " + scope.sql,
          values,
        );
        if (input.levels) {
          await client.query("DELETE FROM registry.school_levels WHERE school_id = $1", [id]);
          await client.query(
            "INSERT INTO registry.school_levels (school_id, level_code) SELECT $1, level_items.level_code FROM unnest($2::text[]) AS level_items(level_code)",
            [id, input.levels],
          );
        }
      }
      if (input.identifiers) {
        await client.query("DELETE FROM registry.school_registry_identifiers WHERE school_id = $1", [id]);
        await this.insertIdentifiers(client, id, input.identifiers);
      }
      await this.writeAudit(client, actor, "school.registration.updated", id, { approvalStatus: existing.approvalStatus });
      return this.getByIdWithClient(client, id, actor);
    }).catch((error: unknown) => {
      if (isUniqueViolation(error)) {
        throw new ConflictException("A school with one of these registry identifiers already exists.");
      }
      throw error;
    });
  }

  async submitForApproval(id: string, actor: GovernmentPrincipal): Promise<SchoolRow> {
    return this.transaction(async (client) => {
      const school = await this.getExisting(client, id, actor, true);
      if (!["DRAFT", "REJECTED"].includes(school.approvalStatus)) {
        throw new ConflictException("Only draft or rejected registrations can be submitted.");
      }
      const readiness = await client.query<{ ready: boolean }>(
        "SELECT s.physical_address IS NOT NULL AND length(btrim(s.physical_address)) >= 5 " +
          "AND s.instruction_mode <> 'NOT_RECORDED' AND s.location IS NOT NULL " +
          "AND EXISTS (SELECT 1 FROM registry.school_levels sl WHERE sl.school_id = s.id) " +
          "AND EXISTS (SELECT 1 FROM geo.wards w WHERE w.id = s.ward_id AND " +
          "(w.geom IS NOT NULL AND ST_Covers(w.geom, s.location::geometry))) AS ready " +
          "FROM registry.schools s WHERE s.id = $1",
        [id],
      );
      if (!readiness.rows[0]?.ready) {
        throw new BadRequestException("Address, active geography, operating mode, school level, and an in-ward GPS coordinate are required before review.");
      }
      await this.assertActiveGeography(client, school.countyId, school.subCountyId, school.wardId);
      await client.query(
        "UPDATE registry.schools SET approval_status = 'PENDING_REVIEW', status = 'PENDING_VERIFICATION', " +
          "submitted_at = now(), reviewed_at = NULL, reviewed_by = NULL, approved_at = NULL, approved_by = NULL, updated_at = now() " +
          "WHERE id = $1",
        [id],
      );
      const reviewId = await this.writeReview(client, id, actor, school.approvalStatus, "PENDING_REVIEW", "SUBMITTED", null);
      await enqueueOutboxEvent(client, {
        aggregateType: "SCHOOL",
        aggregateId: id,
        eventType: "school.registration.submitted.v1",
        eventVersion: 1,
        idempotencyKey: "school-review:" + reviewId,
        sourceSystem: "school-registry",
        sourceSchoolId: id,
        correlationId: reviewId,
        payload: { schoolId: id, approvalStatus: "PENDING_REVIEW" },
      });
      await this.writeAudit(client, actor, "school.registration.submitted", id, {});
      return this.getByIdWithClient(client, id, actor);
    });
  }

  async approve(id: string, decision: SchoolReviewDecision, actor: GovernmentPrincipal): Promise<SchoolRow> {
    return this.review(id, decision, actor, "APPROVED");
  }

  async reject(id: string, decision: SchoolReviewDecision, actor: GovernmentPrincipal): Promise<SchoolRow> {
    return this.review(id, decision, actor, "REJECTED");
  }

  private async review(
    id: string,
    decision: SchoolReviewDecision,
    actor: GovernmentPrincipal,
    nextStatus: "APPROVED" | "REJECTED",
  ): Promise<SchoolRow> {
    return this.transaction(async (client) => {
      const school = await this.getExisting(client, id, actor, true);
      if (school.approvalStatus !== "PENDING_REVIEW") {
        throw new ConflictException("Only registrations awaiting review can be approved or rejected.");
      }
      if (nextStatus === "APPROVED") {
        await this.assertActiveGeography(client, school.countyId, school.subCountyId, school.wardId);
        const location = await client.query<{ valid: boolean }>(
          "SELECT s.location IS NOT NULL AND w.geom IS NOT NULL AND ST_Covers(w.geom, s.location::geometry) AS valid " +
            "FROM registry.schools s JOIN geo.wards w ON w.id = s.ward_id AND w.is_active WHERE s.id = $1",
          [id],
        );
        if (!location.rows[0]?.valid) {
          throw new BadRequestException("School GPS coordinates are outside the active ward boundary.");
        }
      }
      await client.query(
        "UPDATE registry.schools SET approval_status = $2, status = $3, reviewed_at = now(), reviewed_by = $4, " +
          "approved_at = CASE WHEN $2 = 'APPROVED' THEN now() ELSE NULL END, " +
          "approved_by = CASE WHEN $2 = 'APPROVED' THEN $4 ELSE NULL END, updated_at = now() WHERE id = $1",
        [id, nextStatus, nextStatus === "APPROVED" ? "ACTIVE" : "PENDING_VERIFICATION", actor.userId],
      );
      const action = nextStatus === "APPROVED" ? "APPROVED" : "REJECTED";
      const reviewId = await this.writeReview(client, id, actor, "PENDING_REVIEW", nextStatus, action, decision.reason);
      await enqueueOutboxEvent(client, {
        aggregateType: "SCHOOL",
        aggregateId: id,
        eventType: "school.registration." + nextStatus.toLowerCase() + ".v1",
        eventVersion: 1,
        idempotencyKey: "school-review:" + reviewId,
        sourceSystem: "school-registry",
        sourceSchoolId: id,
        correlationId: reviewId,
        payload: { schoolId: id, approvalStatus: nextStatus },
      });
      await this.writeAudit(client, actor, "school.registration." + nextStatus.toLowerCase(), id, { reason: decision.reason });
      return this.getByIdWithClient(client, id, actor);
    });
  }

  private async getExisting(
    client: PoolClient,
    id: string,
    actor: GovernmentPrincipal,
    lock = false,
  ): Promise<ExistingSchool> {
    const scope = schoolScopePredicate("s", actor.geographyScopes, 2);
    const result = await client.query<ExistingSchool>(
      "SELECT s.id, s.status, s.approval_status AS \"approvalStatus\", s.county_id AS \"countyId\", " +
        "s.sub_county_id AS \"subCountyId\", s.ward_id AS \"wardId\", " +
        "ST_Y(s.location::geometry) AS latitude, ST_X(s.location::geometry) AS longitude " +
        "FROM registry.schools s WHERE s.id = $1 AND " + scope.sql + (lock ? " FOR UPDATE OF s" : ""),
      [id, ...scope.values],
    );
    const school = result.rows[0];
    if (!school) throw new NotFoundException("School was not found in the actor's assigned geography.");
    return school;
  }

  private async getByIdWithClient(
    client: Pool | PoolClient,
    id: string,
    actor: GovernmentPrincipal,
  ): Promise<SchoolRow> {
    const scope = schoolScopePredicate("s", actor.geographyScopes, 2);
    const result = await client.query<SchoolRow>(
      SCHOOL_SELECT + " WHERE s.id = $1 AND " + scope.sql +
        " GROUP BY s.id, gc.name, gsc.name, gw.name, lastReview.action, lastReview.reason, lastReview.created_at, integration.last_successful_sync_at, integration.integration_status",
      [id, ...scope.values],
    );
    const school = result.rows[0];
    if (!school) throw new NotFoundException("School was not found in the actor's assigned geography.");
    return school;
  }

  private async assertActiveGeography(
    client: PoolClient,
    countyId: string,
    subCountyId: string,
    wardId: string,
  ): Promise<void> {
    const result = await client.query<{ valid: boolean }>(
      "SELECT EXISTS (" +
        "SELECT 1 FROM geo.counties c " +
        "JOIN geo.sub_counties sc ON sc.county_id = c.id " +
        "JOIN geo.wards w ON w.sub_county_id = sc.id " +
        "WHERE c.id = $1 AND sc.id = $2 AND w.id = $3 " +
        "AND c.is_active AND sc.is_active AND w.is_active" +
        ") AS valid",
      [countyId, subCountyId, wardId],
    );
    if (!result.rows[0]?.valid) {
      throw new BadRequestException("Select an active county, sub-county, and ward from the approved geography registry.");
    }
  }

  private async assertNoPossibleDuplicate(
    client: PoolClient,
    name: string,
    wardId: string,
    officialCode: string | null,
    excludeId?: string,
  ): Promise<void> {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [wardId + ":" + name.trim().toLocaleLowerCase("en")]);
    const candidate = await client.query(
      "SELECT id FROM registry.schools WHERE ward_id = $1 AND lower(btrim(name)) = lower(btrim($2)) " +
        "AND status NOT IN ('CLOSED', 'ARCHIVED') AND (official_code IS NULL OR $3::text IS NULL) AND ($4::uuid IS NULL OR id <> $4::uuid) LIMIT 1",
      [wardId, name, officialCode, excludeId ?? null],
    );
    if (candidate.rowCount) {
      throw new ConflictException("A school with this name already exists in the selected ward; verify it before creating another record.");
    }
  }

  private async assertActiveCategory(client: PoolClient, categoryId: string): Promise<void> {
    const result = await client.query(
      "SELECT 1 FROM registry.school_categories WHERE id = $1 AND is_active",
      [categoryId],
    );
    if (!result.rowCount) throw new BadRequestException("Selected school category is not active.");
  }

  private async insertIdentifiers(
    client: PoolClient,
    schoolId: string,
    identifiers: ReadonlyArray<{ issuer: string; identifierType: string; identifierValue: string }>,
  ): Promise<void> {
    for (const identifier of identifiers) {
      await client.query(
        "INSERT INTO registry.school_registry_identifiers " +
          "(school_id, issuer, identifier_type, identifier_value) VALUES ($1, $2, $3, $4)",
        [schoolId, identifier.issuer, identifier.identifierType, identifier.identifierValue],
      );
    }
  }

  private async writeReview(
    client: PoolClient,
    schoolId: string,
    actor: GovernmentPrincipal,
    previousStatus: string,
    newStatus: string,
    action: "SUBMITTED" | "APPROVED" | "REJECTED",
    reason: string | null,
  ): Promise<string> {
    const result = await client.query<{ id: string }>(
      "INSERT INTO registry.school_registration_reviews " +
        "(school_id, action, previous_status, new_status, actor_user_id, reason) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
      [schoolId, action, previousStatus, newStatus, actor.userId, reason],
    );
    const reviewId = result.rows[0]?.id;
    if (!reviewId) throw new Error("School review insert returned no ID.");
    return reviewId;
  }

  private async writeAudit(
    client: PoolClient,
    actor: GovernmentPrincipal,
    action: string,
    schoolId: string,
    details: Record<string, string>,
  ): Promise<void> {
    await client.query(
      "INSERT INTO audit.audit_logs (actor_user_id, action, resource_type, resource_id, outcome, details) " +
        "VALUES ($1, $2, 'school', $3, 'SUCCESS', $4::jsonb)",
      [actor.userId, action, schoolId, JSON.stringify(details)],
    );
  }

  private async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error: unknown) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
