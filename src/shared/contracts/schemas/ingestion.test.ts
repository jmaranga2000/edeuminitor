import assert from "node:assert/strict";
import test from "node:test";
import {
  AttendanceIngestionSchema,
  EnrollmentIngestionSchema,
  FeeStructureIngestionSchema,
  FinanceTransactionIngestionSchema,
  StaffIngestionSchema,
} from "./ingestion.js";

test("attendance accepts bounded aggregate counts and rejects inconsistent totals", () => {
  const valid = { idempotencyKey: "attendance-2026-04-01-grade-1", academicYearId: "year-2026", attendanceDate: "2026-04-01", gradeCode: "G1", enrolledCount: 40, presentCount: 35, absentCount: 5, lateCount: 2 };
  assert.equal(AttendanceIngestionSchema.parse(valid).contractVersion, 1);
  assert.equal(AttendanceIngestionSchema.safeParse({ ...valid, presentCount: 36 }).success, false);
  assert.equal(AttendanceIngestionSchema.safeParse({ ...valid, studentNames: ["Learner"] }).success, false);
});

test("enrollment requires suppressed counts to remain null", () => {
  const grade = { gradeCode: "G1", genderCode: "FEMALE", enrolledCount: null, isSuppressed: true, suppressionReason: "Small cohort" };
  const base = { idempotencyKey: "enrollment-2026-term-1", sourceSnapshotId: "snapshot-1", academicYearId: "year-2026", asOfDate: "2026-04-01", totalEnrolledCount: null, grades: [grade] };
  assert.equal(EnrollmentIngestionSchema.safeParse(base).success, true);
  assert.equal(EnrollmentIngestionSchema.safeParse({ ...base, grades: [{ ...grade, enrolledCount: 3 }] }).success, false);
});

test("staff counts reject suppressed values reported as zero", () => {
  const base = { idempotencyKey: "staff-2026-term-1", sourceSnapshotId: "snapshot-2", academicYearId: "year-2026", asOfDate: "2026-04-01", categories: [{ categoryCode: "TEACHER", employmentStatus: "PERMANENT", genderCode: "NOT_REPORTED", staffCount: null, isSuppressed: true, suppressionReason: "Small cohort" }] };
  assert.equal(StaffIngestionSchema.safeParse(base).success, true);
  assert.equal(StaffIngestionSchema.safeParse({ ...base, categories: [{ ...base.categories[0], staffCount: 0 }] }).success, false);
});

test("enrollment and staff accept empty snapshots when a school has no active records", () => {
  const enrollment = {
    idempotencyKey: "enrollment-empty-2026-04-01", sourceSnapshotId: "snapshot-empty-enrollment",
    academicYearId: "year-2026", asOfDate: "2026-04-01", totalEnrolledCount: 0, grades: [],
  };
  const staff = {
    idempotencyKey: "staff-empty-2026-04-01", sourceSnapshotId: "snapshot-empty-staff",
    academicYearId: "year-2026", asOfDate: "2026-04-01", categories: [],
  };
  assert.equal(EnrollmentIngestionSchema.safeParse(enrollment).success, true);
  assert.equal(StaffIngestionSchema.safeParse(staff).success, true);
});

test("fee structures and transactions require decimal strings and stable source identifiers", () => {
  const fee = { idempotencyKey: "fee-v1", sourceRecordId: "fee-2026-g1", academicYearId: "year-2026", code: "G1-T1", name: "Grade 1 Term 1", status: "ACTIVE", effectiveFrom: "2026-01-01", items: [{ itemCode: "TUITION", description: "Tuition", amount: "1200.50" }] };
  assert.equal(FeeStructureIngestionSchema.safeParse(fee).success, true);
  assert.equal(FeeStructureIngestionSchema.safeParse({ ...fee, items: [{ ...fee.items[0], amount: "1e6" }] }).success, false);
  const transaction = { idempotencyKey: "payment-1", externalTransactionId: "MPESA-1", academicYearId: "year-2026", transactionType: "PAYMENT", paymentChannel: "MPESA", amount: "1200.50", status: "CONFIRMED", occurredAt: "2026-04-01T12:30:00.000Z" };
  assert.equal(FinanceTransactionIngestionSchema.safeParse(transaction).success, true);
  assert.equal(FinanceTransactionIngestionSchema.safeParse({ ...transaction, studentName: "Learner" }).success, false);
});
