import assert from "node:assert/strict";
import test from "node:test";
import { EventEnvelopeSchema } from "@edumonitor/contracts";
import { buildIngestionOutboxEvent } from "./ingestion-events.js";

const claims = {
  integrationId: "d7df305e-19fc-4fbb-891c-00b0b8ac253c",
  systemCode: "EDUCBE",
  schoolId: "d1ac2987-bbd2-49c4-8915-d970ddab2fda",
};

test("outbox event is a versioned, school-scoped envelope with stable idempotency", () => {
  const first = buildIngestionOutboxEvent(claims, "attendance.students.v1", "attendance-2026-12-15", {
    attendanceDate: "2026-12-15",
    presentCount: 120,
  }, { resourceType: "student_attendance", resourceId: "attendance-row-1" });
  const retry = buildIngestionOutboxEvent(claims, "attendance.students.v1", "attendance-2026-12-15", {
    attendanceDate: "2026-12-15",
    presentCount: 120,
  }, { resourceType: "student_attendance", resourceId: "attendance-row-1" });
  assert.equal(first.eventType, "attendance.recorded.v1");
  assert.equal(first.idempotencyKey, retry.idempotencyKey);
  assert.equal(first.sourceSchoolId, claims.schoolId);
  assert.equal(EventEnvelopeSchema.safeParse({
    eventId: first._id,
    eventType: first.eventType,
    eventVersion: first.eventVersion,
    occurredAt: first.occurredAt.toISOString(),
    producedAt: new Date().toISOString(),
    source: { system: first.sourceSystem, integrationId: first.sourceIntegrationId, schoolId: first.sourceSchoolId },
    correlationId: first.correlationId,
    idempotencyKey: first.idempotencyKey,
    payload: first.payload,
  }).success, true);
});

test("outbox event types distinguish corrections and finance outcomes", () => {
  const attendanceCorrection = buildIngestionOutboxEvent(claims, "attendance.students.v1", "attendance-correction", {
    attendanceDate: "2026-12-15", correctionReason: "Verified against the signed register.",
  }, { resourceType: "student_attendance", resourceId: "attendance-row-1" });
  const refund = buildIngestionOutboxEvent(claims, "finance.transaction.v1", "refund-1", {
    transactionType: "REFUND", status: "CONFIRMED", occurredAt: "2026-12-15T10:00:00Z",
  }, { resourceType: "finance_transaction", resourceId: "payment-row-1" });
  const pendingRefund = buildIngestionOutboxEvent(claims, "finance.transaction.v1", "refund-2", {
    transactionType: "REFUND", status: "PENDING", occurredAt: "2026-12-15T10:00:00Z",
  }, { resourceType: "finance_transaction", resourceId: "payment-row-2" });
  assert.equal(attendanceCorrection.eventType, "attendance.corrected.v1");
  assert.equal(refund.eventType, "finance.payment.refunded.v1");
  assert.equal(pendingRefund.eventType, "finance.transaction.recorded.v1");
});
