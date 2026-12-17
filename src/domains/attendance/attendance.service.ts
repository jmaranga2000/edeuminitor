import { ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import {
  MonitoringCorrectionModel,
  StaffAttendanceModel,
  StudentAttendanceModel,
  checksumIngestionPayload,
  resolveActiveIntegrationSchool,
  serializeMongoValue,
  withIngestionReceipt,
  type MachineIntegrationClaims,
} from "../../shared/database/index.js";
import { schoolScopeFilter, type GovernmentPrincipal } from "../../shared/auth/index.js";
import type { AttendanceIngestion, MonitoringListQuery, StaffAttendanceIngestion } from "../../shared/contracts/index.js";
import { IdempotencyConflictError, IntegrationInactiveError, IngestionDuplicateKeyError } from "../../shared/database/index.js";

function filter(query: MonitoringListQuery, actor: GovernmentPrincipal, dateField: string) {
  const criteria: Record<string, unknown> = { ...schoolScopeFilter(actor.geographyScopes) };
  if (query.schoolId) criteria.schoolId = query.schoolId;
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = new Date(query.from + "T00:00:00.000Z");
    if (query.to) range.$lt = new Date(new Date(query.to + "T00:00:00.000Z").getTime() + 86_400_000);
    criteria[dateField] = range;
  }
  return criteria;
}

function conflict(error: unknown): never {
  if (error instanceof IntegrationInactiveError) throw new ForbiddenException(error.message);
  if (error instanceof IdempotencyConflictError) throw new ConflictException(error.message);
  if (error instanceof IngestionDuplicateKeyError) throw new ConflictException(error.message);
  throw error;
}

@Injectable()
export class AttendanceService {
  async listStudentAttendance(query: MonitoringListQuery, actor: GovernmentPrincipal) {
    const criteria = filter(query, actor, "attendanceDate");
    const [items, total] = await Promise.all([
      StudentAttendanceModel.find(criteria).sort({ attendanceDate: -1, _id: -1 })
        .skip((query.page - 1) * query.pageSize).limit(query.pageSize).lean().exec(),
      StudentAttendanceModel.countDocuments(criteria).exec(),
    ]);
    return { items: serializeMongoValue(items), page: query.page, pageSize: query.pageSize, total };
  }

  async listStaffAttendance(query: MonitoringListQuery, actor: GovernmentPrincipal) {
    const criteria = filter(query, actor, "attendanceDate");
    const [items, total] = await Promise.all([
      StaffAttendanceModel.find(criteria).sort({ attendanceDate: -1, _id: -1 })
        .skip((query.page - 1) * query.pageSize).limit(query.pageSize).lean().exec(),
      StaffAttendanceModel.countDocuments(criteria).exec(),
    ]);
    return { items: serializeMongoValue(items), page: query.page, pageSize: query.pageSize, total };
  }

  async ingestStudentAttendance(input: AttendanceIngestion, claims: MachineIntegrationClaims) {
    const school = await resolveActiveIntegrationSchool(claims, "attendance.write");
    if (!school) throw new ForbiddenException("The integration is not active for an approved school or lacks attendance.write scope.");
    try {
      return await withIngestionReceipt(claims, "attendance.write", "attendance.students.v1", input.idempotencyKey, input, async (session) => {
        const key = { schoolId: school.schoolId, academicYearId: input.academicYearId, attendanceDate: new Date(input.attendanceDate + "T00:00:00.000Z"), gradeCode: input.gradeCode, streamCode: input.streamCode };
        const current = await StudentAttendanceModel.findOne(key).session(session).lean().exec();
        const payloadChecksum = checksumIngestionPayload(input);
        if (current) {
          const row = current as Record<string, unknown>;
          if (row.payloadChecksum === payloadChecksum) return { resourceType: "student_attendance", resourceId: String(row._id) };
          if (!input.correctionReason) throw new ConflictException("This attendance period already has a different report. Submit a correctionReason to preserve and replace it.");
          const previousRevision = typeof row.revision === "number" ? row.revision : 1;
          await MonitoringCorrectionModel.create([{
            _id: randomUUID(), schoolId: school.schoolId, integrationId: claims.integrationId,
            recordType: "STUDENT_ATTENDANCE", sourceRecordId: String(row._id), previousRevision,
            correctionReason: input.correctionReason, snapshot: row,
          }], { session });
          const updated = await StudentAttendanceModel.updateOne({ _id: row._id }, { $set: {
            ...key, schoolName: school.schoolName, schoolScope: school.schoolScope,
            enrolledCount: input.enrolledCount, presentCount: input.presentCount, absentCount: input.absentCount,
            lateCount: input.lateCount, excusedCount: input.excusedCount, unknownCount: input.unknownCount,
            sourceSubmissionId: input.idempotencyKey, sourceSystem: claims.systemCode, integrationId: claims.integrationId,
            idempotencyKey: input.idempotencyKey, payloadChecksum, revision: previousRevision + 1,
          } }, { session });
          if (updated.matchedCount !== 1) throw new ConflictException("Attendance changed during correction. Retry with a new idempotency key.");
          return { resourceType: "student_attendance", resourceId: String(row._id) };
        }
        const record = new StudentAttendanceModel({
          _id: randomUUID(), ...key, schoolName: school.schoolName, schoolScope: school.schoolScope,
          enrolledCount: input.enrolledCount, presentCount: input.presentCount, absentCount: input.absentCount,
          lateCount: input.lateCount, excusedCount: input.excusedCount, unknownCount: input.unknownCount,
          sourceSubmissionId: input.idempotencyKey, sourceSystem: claims.systemCode, integrationId: claims.integrationId,
          idempotencyKey: input.idempotencyKey, payloadChecksum, revision: 1,
        });
        await record.save({ session });
        return { resourceType: "student_attendance", resourceId: String(record._id) };
      });
    } catch (error) { return conflict(error); }
  }

  async ingestStaffAttendance(input: StaffAttendanceIngestion, claims: MachineIntegrationClaims) {
    const school = await resolveActiveIntegrationSchool(claims, "staff.write");
    if (!school) throw new ForbiddenException("The integration is not active for an approved school or lacks staff.write scope.");
    try {
      return await withIngestionReceipt(claims, "staff.write", "attendance.staff.v1", input.idempotencyKey, input, async (session) => {
        const key = { schoolId: school.schoolId, attendanceDate: new Date(input.attendanceDate + "T00:00:00.000Z"), staffCategoryCode: input.staffCategoryCode };
        const current = await StaffAttendanceModel.findOne(key).session(session).lean().exec();
        const payloadChecksum = checksumIngestionPayload(input);
        if (current) {
          const row = current as Record<string, unknown>;
          if (row.payloadChecksum === payloadChecksum) return { resourceType: "staff_attendance", resourceId: String(row._id) };
          if (!input.correctionReason) throw new ConflictException("This staff attendance period already has a different report. Submit a correctionReason to preserve and replace it.");
          const previousRevision = typeof row.revision === "number" ? row.revision : 1;
          await MonitoringCorrectionModel.create([{
            _id: randomUUID(), schoolId: school.schoolId, integrationId: claims.integrationId,
            recordType: "STAFF_ATTENDANCE", sourceRecordId: String(row._id), previousRevision,
            correctionReason: input.correctionReason, snapshot: row,
          }], { session });
          const updated = await StaffAttendanceModel.updateOne({ _id: row._id }, { $set: {
            ...key, schoolName: school.schoolName, schoolScope: school.schoolScope,
            totalCount: input.totalCount, presentCount: input.presentCount, absentCount: input.absentCount,
            onLeaveCount: input.onLeaveCount, unknownCount: input.unknownCount,
            sourceSubmissionId: input.idempotencyKey, sourceSystem: claims.systemCode,
            integrationId: claims.integrationId, idempotencyKey: input.idempotencyKey, payloadChecksum,
            revision: previousRevision + 1,
          } }, { session });
          if (updated.matchedCount !== 1) throw new ConflictException("Staff attendance changed during correction. Retry with a new idempotency key.");
          return { resourceType: "staff_attendance", resourceId: String(row._id) };
        }
        const record = new StaffAttendanceModel({
          _id: randomUUID(), ...key, schoolName: school.schoolName, schoolScope: school.schoolScope,
          totalCount: input.totalCount, presentCount: input.presentCount, absentCount: input.absentCount,
          onLeaveCount: input.onLeaveCount, unknownCount: input.unknownCount,
          sourceSubmissionId: input.idempotencyKey, sourceSystem: claims.systemCode,
          integrationId: claims.integrationId, idempotencyKey: input.idempotencyKey, payloadChecksum, revision: 1,
        });
        await record.save({ session });
        return { resourceType: "staff_attendance", resourceId: String(record._id) };
      });
    } catch (error) { return conflict(error); }
  }
}
