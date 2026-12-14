import { randomUUID } from "node:crypto";
import { EventEnvelopeSchema } from "@edumonitor/contracts";
import type { PoolClient } from "pg";
import { canonicalJson } from "./event-utils.js";

export type OutboxEventInput = {
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  eventVersion: number;
  idempotencyKey: string;
  sourceSystem: string;
  sourceIntegrationId?: string;
  sourceSchoolId?: string;
  correlationId?: string;
  occurredAt?: string | Date;
  payload: Record<string, unknown>;
};

type ExistingOutboxRow = {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  eventVersion: number;
  sourceSystem: string;
  sourceIntegrationId: string | null;
  sourceSchoolId: string | null;
  payload: Record<string, unknown>;
};

export async function enqueueOutboxEvent(client: PoolClient, input: OutboxEventInput): Promise<string> {
  if (!input.aggregateType.trim() || input.aggregateType.length > 80) {
    throw new Error("Outbox aggregate type must contain 1 to 80 characters.");
  }
  const eventId = randomUUID();
  const occurredAt = input.occurredAt instanceof Date
    ? input.occurredAt.toISOString()
    : input.occurredAt ?? new Date().toISOString();
  const parsed = EventEnvelopeSchema.safeParse({
    eventId,
    eventType: input.eventType,
    eventVersion: input.eventVersion,
    occurredAt,
    producedAt: new Date().toISOString(),
    source: {
      system: input.sourceSystem,
      ...(input.sourceIntegrationId ? { integrationId: input.sourceIntegrationId } : {}),
      ...(input.sourceSchoolId ? { schoolId: input.sourceSchoolId } : {}),
    },
    correlationId: input.correlationId ?? eventId,
    idempotencyKey: input.idempotencyKey,
    payload: input.payload,
  });
  if (!parsed.success) throw new Error("Outbox event failed contract validation: " + parsed.error.issues.map((issue) => issue.message).join(" "));
  const payload = JSON.stringify(parsed.data.payload);
  if (payload === undefined) throw new Error("Outbox payload is not JSON serializable.");

  const inserted = await client.query<{ id: string }>(
    "INSERT INTO eventing.event_outbox " +
      "(id, aggregate_type, aggregate_id, event_type, event_version, idempotency_key, correlation_id, occurred_at, " +
      "source_system, source_integration_id, source_school_id, payload) " +
      "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb) " +
      "ON CONFLICT (idempotency_key) DO NOTHING RETURNING id",
    [
      parsed.data.eventId,
      input.aggregateType,
      input.aggregateId,
      parsed.data.eventType,
      parsed.data.eventVersion,
      parsed.data.idempotencyKey,
      parsed.data.correlationId,
      parsed.data.occurredAt,
      parsed.data.source.system,
      parsed.data.source.integrationId ?? null,
      parsed.data.source.schoolId ?? null,
      payload,
    ],
  );
  const insertedId = inserted.rows[0]?.id;
  if (insertedId) return insertedId;

  const existing = await client.query<ExistingOutboxRow>(
    "SELECT id, aggregate_type AS \"aggregateType\", aggregate_id AS \"aggregateId\", event_type AS \"eventType\", " +
      "event_version AS \"eventVersion\", source_system AS \"sourceSystem\", " +
      "source_integration_id AS \"sourceIntegrationId\", source_school_id AS \"sourceSchoolId\", payload " +
      "FROM eventing.event_outbox WHERE idempotency_key = $1",
    [parsed.data.idempotencyKey],
  );
  const row = existing.rows[0];
  if (!row) throw new Error("Outbox idempotency conflict could not be resolved.");
  const sameEvent =
    row.aggregateType === input.aggregateType &&
    row.aggregateId === input.aggregateId &&
    row.eventType === parsed.data.eventType &&
    row.eventVersion === parsed.data.eventVersion &&
    row.sourceSystem === parsed.data.source.system &&
    row.sourceIntegrationId === (parsed.data.source.integrationId ?? null) &&
    row.sourceSchoolId === (parsed.data.source.schoolId ?? null) &&
    canonicalJson(row.payload) === canonicalJson(parsed.data.payload);
  if (!sameEvent) throw new Error("Outbox idempotency key was reused for a different event.");
  return row.id;
}
