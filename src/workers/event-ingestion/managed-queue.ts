import { randomUUID } from "node:crypto";
import { send } from "@vercel/queue";
import {
  EventEnvelopeSchema,
  type EventEnvelope,
} from "../../shared/contracts/index";
import {
  eventEnvelopeChecksum,
  outboxRetryDelaySeconds,
} from "../../shared/messaging/event-utils";
import {
  EventInboxModel,
  EventOutboxModel,
} from "../../shared/database/index";

const MAX_INGESTION_RETRIES = 5;
const MAX_OUTBOX_ATTEMPTS = 10;
const OUTBOX_BATCH_SIZE = 25;
const OUTBOX_LEASE_SECONDS = 60;
const QUEUE_RETENTION_SECONDS = 7 * 24 * 60 * 60;
const EVENT_TOPIC = "edumonitor-events";
const DEAD_LETTER_TOPIC = "edumonitor-event-dead-letter";

type MongoOutboxRow = {
  _id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  eventVersion: number;
  idempotencyKey: string;
  correlationId: string | null;
  occurredAt: Date;
  createdAt: Date;
  sourceSystem: string;
  sourceIntegrationId: string | null;
  sourceSchoolId: string | null;
  payload: Record<string, unknown>;
  attempts: number;
};

class PermanentEventError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

function errorSummary(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 500);
  return "Unknown event processing error.";
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

function duplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error as { code?: unknown }).code === 11000;
}

function createMongoEnvelope(row: MongoOutboxRow): EventEnvelope {
  return EventEnvelopeSchema.parse({
    eventId: row._id,
    eventType: row.eventType,
    eventVersion: row.eventVersion,
    occurredAt: row.occurredAt.toISOString(),
    producedAt: row.createdAt.toISOString(),
    source: {
      system: row.sourceSystem,
      ...(row.sourceIntegrationId ? { integrationId: row.sourceIntegrationId } : {}),
      ...(row.sourceSchoolId ? { schoolId: row.sourceSchoolId } : {}),
    },
    correlationId: row.correlationId ?? row._id,
    idempotencyKey: row.idempotencyKey,
    payload: row.payload,
  });
}

async function deadLetterEvent(
  payload: unknown,
  reasonCode: string,
  reason: string,
  messageId: string,
): Promise<void> {
  await send(DEAD_LETTER_TOPIC, {
    source: "event-ingestion",
    messageId,
    deadLetteredAt: new Date().toISOString(),
    reasonCode,
    reason: reason.slice(0, 500),
    payload,
  }, {
    retentionSeconds: QUEUE_RETENTION_SECONDS,
    idempotencyKey: "event-dlq:" + messageId,
  });
}

async function ingestEvent(payload: unknown): Promise<void> {
  const parsed = EventEnvelopeSchema.safeParse(payload);
  if (!parsed.success) {
    throw new PermanentEventError("INVALID_EVENT_ENVELOPE", "Event envelope validation failed.");
  }
  const envelope = parsed.data;
  const checksum = eventEnvelopeChecksum(envelope);
  try {
    await EventInboxModel.create([{
      _id: randomUUID(),
      sourceSystem: envelope.source.system,
      eventId: envelope.eventId,
      eventType: envelope.eventType,
      eventVersion: envelope.eventVersion,
      idempotencyKey: envelope.idempotencyKey,
      correlationId: envelope.correlationId,
      occurredAt: new Date(envelope.occurredAt),
      payload: envelope.payload,
      payloadChecksum: checksum,
      status: "RECEIVED",
      attempts: 0,
    }]);
  } catch (error: unknown) {
    if (!duplicateKey(error)) throw error;
    const existing = await EventInboxModel.findOne({
      sourceSystem: envelope.source.system,
      idempotencyKey: envelope.idempotencyKey,
    }).lean().exec();
    if (record(existing).payloadChecksum !== checksum) {
      throw new PermanentEventError(
        "IDEMPOTENCY_CONFLICT",
        "The idempotency key was already used for a different event.",
      );
    }
  }
}

export async function processQueuedEvent(
  payload: unknown,
  metadata: { messageId: string; deliveryCount: number },
): Promise<void> {
  try {
    await ingestEvent(payload);
  } catch (error: unknown) {
    if (error instanceof PermanentEventError) {
      await deadLetterEvent(payload, error.code, error.message, metadata.messageId);
      return;
    }
    if (metadata.deliveryCount >= MAX_INGESTION_RETRIES) {
      await deadLetterEvent(payload, "INGESTION_RETRIES_EXHAUSTED", errorSummary(error), metadata.messageId);
      return;
    }
    throw error;
  }
}

export function eventRetryDelay(deliveryCount: number): number {
  return Math.min(300, 5 * 2 ** Math.max(0, deliveryCount - 1));
}

async function claimMongoOutbox(): Promise<MongoOutboxRow[]> {
  const rows: MongoOutboxRow[] = [];
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + OUTBOX_LEASE_SECONDS * 1_000);
  for (let index = 0; index < OUTBOX_BATCH_SIZE; index += 1) {
    const row = await EventOutboxModel.findOneAndUpdate({
      $or: [
        {
          status: { $in: ["PENDING", "RETRY"] },
          $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }],
        },
        { status: "PUBLISHING", nextAttemptAt: { $lte: now } },
      ],
    }, {
      $set: { status: "PUBLISHING", nextAttemptAt: leaseUntil },
      $inc: { attempts: 1 },
    }, { sort: { createdAt: 1 }, new: true }).lean().exec();
    if (!row) break;
    rows.push(row as unknown as MongoOutboxRow);
  }
  return rows;
}

async function retryMongoOutbox(row: MongoOutboxRow, error: unknown, code: string): Promise<void> {
  await EventOutboxModel.updateOne({ _id: row._id, status: "PUBLISHING" }, {
    $set: {
      status: "RETRY",
      nextAttemptAt: new Date(Date.now() + outboxRetryDelaySeconds(row.attempts) * 1_000),
      lastErrorCode: code,
      lastErrorSummary: errorSummary(error),
    },
  }).exec();
}

async function deadLetterMongoOutbox(row: MongoOutboxRow, error: unknown): Promise<void> {
  await send(DEAD_LETTER_TOPIC, {
    source: "mongo-event-outbox",
    outboxId: row._id,
    attempts: row.attempts,
    deadLetteredAt: new Date().toISOString(),
    reason: errorSummary(error),
    event: {
      eventId: row._id,
      eventType: row.eventType,
      eventVersion: row.eventVersion,
      aggregateType: row.aggregateType,
      aggregateId: row.aggregateId,
      payload: row.payload,
    },
  }, {
    retentionSeconds: QUEUE_RETENTION_SECONDS,
    idempotencyKey: "outbox-dlq:" + row._id,
  });
  await EventOutboxModel.updateOne({ _id: row._id, status: "PUBLISHING" }, {
    $set: {
      status: "DEAD_LETTER",
      nextAttemptAt: null,
      lastErrorCode: "PUBLISH_RETRIES_EXHAUSTED",
      lastErrorSummary: errorSummary(error),
    },
  }).exec();
}

async function publishMongoOutboxRow(row: MongoOutboxRow): Promise<void> {
  let envelope: EventEnvelope;
  try {
    envelope = createMongoEnvelope(row);
  } catch (error: unknown) {
    await deadLetterMongoOutbox(row, error);
    return;
  }
  try {
    await send(EVENT_TOPIC, envelope, {
      retentionSeconds: QUEUE_RETENTION_SECONDS,
      idempotencyKey: "event-outbox:" + row._id,
    });
  } catch (error: unknown) {
    if (row.attempts >= MAX_OUTBOX_ATTEMPTS) {
      try {
        await deadLetterMongoOutbox(row, error);
      } catch (deadLetterError: unknown) {
        await retryMongoOutbox(row, deadLetterError, "DLQ_PUBLISH_FAILED");
        throw deadLetterError;
      }
    } else {
      await retryMongoOutbox(row, error, "PUBLISH_FAILED");
    }
    return;
  }
  await EventOutboxModel.updateOne({ _id: row._id, status: "PUBLISHING" }, {
    $set: {
      status: "PUBLISHED",
      publishedAt: new Date(),
      nextAttemptAt: null,
      lastErrorCode: null,
      lastErrorSummary: null,
    },
  }).exec();
}

export async function publishPendingMongoOutbox(): Promise<void> {
  let batches = 0;
  while (batches < 4) {
    const rows = await claimMongoOutbox();
    if (!rows.length) return;
    batches += 1;
    await Promise.all(rows.map(async (row) => {
      try {
        await publishMongoOutboxRow(row);
      } catch (error: unknown) {
        console.error("Mongo outbox delivery failed for " + row._id, error);
      }
    }));
    if (rows.length < OUTBOX_BATCH_SIZE) return;
  }
}
