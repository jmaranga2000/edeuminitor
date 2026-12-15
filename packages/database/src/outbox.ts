import { randomUUID } from "node:crypto";
import type mongoose from "mongoose";
import { EventEnvelopeSchema } from "@edumonitor/contracts";
import { EventOutboxModel } from "./models.js";

export type MongoOutboxEventInput = {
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

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => JSON.stringify(key) + ":" + stableJson(child)).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

export async function enqueueMongoOutboxEvent(
  session: mongoose.ClientSession,
  input: MongoOutboxEventInput,
): Promise<string> {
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
  if (!parsed.success) {
    throw new Error("Outbox event failed contract validation: " + parsed.error.issues.map((issue) => issue.message).join(" "));
  }

  const outboxId = randomUUID();
  const row = await EventOutboxModel.findOneAndUpdate(
    { idempotencyKey: parsed.data.idempotencyKey },
    { $setOnInsert: {
      _id: outboxId,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      eventType: parsed.data.eventType,
      eventVersion: parsed.data.eventVersion,
      idempotencyKey: parsed.data.idempotencyKey,
      correlationId: parsed.data.correlationId,
      occurredAt: new Date(parsed.data.occurredAt),
      sourceSystem: parsed.data.source.system,
      sourceIntegrationId: parsed.data.source.integrationId ?? null,
      sourceSchoolId: parsed.data.source.schoolId ?? null,
      payload: parsed.data.payload,
      status: "PENDING",
      attempts: 0,
    } },
    { upsert: true, new: true, session, setDefaultsOnInsert: true },
  ).lean().exec();
  if (!row) throw new Error("Outbox event could not be persisted.");

  const stored = row as unknown as Record<string, unknown>;
  const sameEvent = stored.aggregateType === input.aggregateType &&
    stored.aggregateId === input.aggregateId &&
    stored.eventType === parsed.data.eventType &&
    stored.eventVersion === parsed.data.eventVersion &&
    stored.sourceSystem === parsed.data.source.system &&
    (stored.sourceIntegrationId ?? undefined) === parsed.data.source.integrationId &&
    (stored.sourceSchoolId ?? undefined) === parsed.data.source.schoolId &&
    stableJson(stored.payload) === stableJson(parsed.data.payload);
  if (!sameEvent) throw new Error("Outbox idempotency key was reused for a different event.");
  return String(stored._id);
}
