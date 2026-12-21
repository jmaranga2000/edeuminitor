import { createHash, randomUUID } from "node:crypto";
import { EventEnvelopeSchema } from "../contracts/index.ts";

type EventClaims = { integrationId: string; systemCode: string; schoolId: string };
type IngestionResource = { resourceType: string; resourceId: string };

const EVENT_TYPES: Record<string, string> = {
  "school.profile.v1": "school.profile.synced.v1",
  "attendance.students.v1": "attendance.recorded.v1",
  "attendance.staff.v1": "staff.attendance.recorded.v1",
  "enrollment.snapshot.v1": "enrollment.snapshot.submitted.v1",
  "staff.snapshot.v1": "staff.snapshot.submitted.v1",
  "finance.fee-structure.v1": "finance.fee_structure.updated.v1",
  "finance.summary.v1": "finance.summary.submitted.v1",
};

function eventType(operation: string, input: Record<string, unknown>): string {
  if (input.correctionReason && operation === "attendance.students.v1") return "attendance.corrected.v1";
  if (input.correctionReason && operation === "attendance.staff.v1") return "staff.attendance.corrected.v1";
  if (operation === "finance.transaction.v1") {
    if (input.transactionType === "PAYMENT" && input.status === "CONFIRMED") return "finance.payment.confirmed.v1";
    if (input.transactionType === "REFUND" && input.status === "CONFIRMED") return "finance.payment.refunded.v1";
    if (input.status === "REVERSED" || (input.transactionType === "REVERSAL" && input.status === "CONFIRMED")) return "finance.payment.reversed.v1";
    return "finance.transaction.recorded.v1";
  }
  const configured = EVENT_TYPES[operation];
  if (!configured) throw new Error("No domain event is configured for ingestion operation " + operation + ".");
  return configured;
}

function occurredAt(input: Record<string, unknown>): Date {
  const value = input.occurredAt ?? input.reportedAt ?? input.attendanceDate ?? input.asOfDate ?? input.effectiveFrom;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return new Date();
  return new Date(value);
}

export function buildIngestionOutboxEvent(
  claims: EventClaims,
  operation: string,
  idempotencyKey: string,
  payload: unknown,
  resource: IngestionResource,
) {
  const eventId = randomUUID();
  const input = payload as Record<string, unknown>;
  const correlationId = typeof input.correlationId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.correlationId)
    ? input.correlationId
    : randomUUID();
  const envelope = EventEnvelopeSchema.parse({
    eventId,
    eventType: eventType(operation, input),
    eventVersion: 1,
    occurredAt: occurredAt(input).toISOString(),
    producedAt: new Date().toISOString(),
    source: { system: claims.systemCode, integrationId: claims.integrationId, schoolId: claims.schoolId },
    correlationId,
    idempotencyKey: "ingestion:" + createHash("sha256")
      .update(claims.integrationId + ":" + operation + ":" + idempotencyKey).digest("hex"),
    payload: {
      operation,
      sourceSubmissionId: idempotencyKey,
      resourceType: resource.resourceType,
      resourceId: resource.resourceId,
      data: input,
    },
  });
  return {
    _id: eventId,
    aggregateType: "monitoring." + resource.resourceType,
    aggregateId: resource.resourceId,
    eventType: envelope.eventType,
    eventVersion: envelope.eventVersion,
    idempotencyKey: envelope.idempotencyKey,
    correlationId: envelope.correlationId,
    occurredAt: new Date(envelope.occurredAt),
    sourceSystem: envelope.source.system,
    sourceIntegrationId: envelope.source.integrationId,
    sourceSchoolId: envelope.source.schoolId,
    payload: envelope.payload,
    status: "PENDING",
    attempts: 0,
  };
}
