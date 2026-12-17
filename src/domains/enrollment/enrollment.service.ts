import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { EnrollmentSnapshotModel, IdempotencyConflictError, IntegrationInactiveError, IngestionDuplicateKeyError, checksumIngestionPayload, resolveActiveIntegrationSchool, serializeMongoValue, withIngestionReceipt } from "../../shared/database/index.js";
import type { MachineIntegrationClaims } from "../../shared/database/index.js";
import { schoolScopeFilter, type GovernmentPrincipal } from "../../shared/auth/index.js";
import type { EnrollmentIngestion, MonitoringListQuery } from "../../shared/contracts/index.js";
import { randomUUID } from "node:crypto";

function filter(query: MonitoringListQuery, actor: GovernmentPrincipal) {
  const criteria: Record<string, unknown> = { ...schoolScopeFilter(actor.geographyScopes) };
  if (query.schoolId) criteria.schoolId = query.schoolId;
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = new Date(query.from + "T00:00:00.000Z");
    if (query.to) range.$lt = new Date(new Date(query.to + "T00:00:00.000Z").getTime() + 86_400_000);
    criteria.asOfDate = range;
  }
  return criteria;
}

@Injectable()
export class EnrollmentService {
  async ingestSnapshot(input: EnrollmentIngestion, claims: MachineIntegrationClaims) {
    const school = await resolveActiveIntegrationSchool(claims, "enrollment.write");
    if (!school) throw new ForbiddenException("The integration is not active for an approved school or lacks enrollment.write scope.");
    try {
      return await withIngestionReceipt(claims, "enrollment.write", "enrollment.snapshot.v1", input.idempotencyKey, input, async (session) => {
        const payloadChecksum = checksumIngestionPayload(input);
        const record = new EnrollmentSnapshotModel({
          _id: randomUUID(), schoolId: school.schoolId, schoolName: school.schoolName, schoolScope: school.schoolScope,
          totalEnrolledCount: input.totalEnrolledCount, academicYearId: input.academicYearId,
          asOfDate: new Date(input.asOfDate + "T00:00:00.000Z"), sourceSystem: claims.systemCode,
          sourceSnapshotId: input.sourceSnapshotId, integrationId: claims.integrationId, idempotencyKey: input.idempotencyKey,
          payloadChecksum, status: "RECEIVED",
          dataQualitySummary: { suppressedGradeCells: input.grades.filter((grade) => grade.isSuppressed).length }, grades: input.grades,
        });
        await record.save({ session });
        return { resourceType: "enrollment_snapshot", resourceId: String(record._id) };
      });
    } catch (error) {
      if (error instanceof IntegrationInactiveError) throw new ForbiddenException(error.message);
      if (error instanceof IdempotencyConflictError || error instanceof IngestionDuplicateKeyError) throw new ConflictException(error.message);
      if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === 11000) throw new ConflictException("The source snapshot ID has already been received with another idempotency key.");
      throw error;
    }
  }

  async listSnapshots(query: MonitoringListQuery, actor: GovernmentPrincipal) {
    const criteria = filter(query, actor);
    const [items, total] = await Promise.all([
      EnrollmentSnapshotModel.find(criteria).select("-grades").sort({ asOfDate: -1, _id: -1 })
        .skip((query.page - 1) * query.pageSize).limit(query.pageSize).lean().exec(),
      EnrollmentSnapshotModel.countDocuments(criteria).exec(),
    ]);
    return { items: serializeMongoValue(items), page: query.page, pageSize: query.pageSize, total };
  }

  async getSnapshot(id: string, actor: GovernmentPrincipal) {
    const criteria = { _id: id, ...schoolScopeFilter(actor.geographyScopes) };
    const snapshot = await EnrollmentSnapshotModel.findOne(criteria).lean().exec();
    if (!snapshot) throw new NotFoundException("Enrollment snapshot not found in the actor's assigned geography.");
    return serializeMongoValue(snapshot);
  }
}
