import { randomUUID } from "node:crypto";
import type { ConfirmChannel, ConsumeMessage, Options } from "amqplib";
import { EventEnvelopeSchema, type EventEnvelope } from "../../shared/contracts/index.js";
import { eventEnvelopeChecksum, outboxRetryDelaySeconds, EXCHANGES, QUEUES } from "../../shared/messaging/index.js";
import { EventInboxModel } from "../../shared/database/index.js";
const MAX_INGESTION_RETRIES = 5;
const MAX_OUTBOX_ATTEMPTS = 10;
const OUTBOX_BATCH_SIZE = 25;
const OUTBOX_LEASE_SECONDS = 60;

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

type MongoOutboxModel = typeof import("../../shared/database/index.js")["EventOutboxModel"];
let mongoOutboxModelPromise: Promise<MongoOutboxModel> | undefined;

async function mongoOutboxModel(): Promise<MongoOutboxModel> {
  mongoOutboxModelPromise ??= import("../../shared/database/index.js").then((database) => database.EventOutboxModel);
  return mongoOutboxModelPromise;
}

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

export function retryCount(value: unknown): number {
  if (value === undefined) return 0;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : MAX_INGESTION_RETRIES;
}

function publishConfirmed(
  channel: ConfirmChannel,
  exchange: string,
  routingKey: string,
  content: Buffer,
  options: Options.Publish,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    channel.publish(exchange, routingKey, content, options, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function queueConfirmed(
  channel: ConfirmChannel,
  queue: string,
  content: Buffer,
  options: Options.Publish,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    channel.sendToQueue(queue, content, options, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

async function deadLetterMessage(
  channel: ConfirmChannel,
  message: ConsumeMessage,
  reasonCode: string,
  reason: string,
): Promise<void> {
  await publishConfirmed(
    channel,
    EXCHANGES.dlx,
    "dlq.event-ingestion",
    message.content,
    {
      persistent: true,
      contentType: message.properties.contentType ?? "application/octet-stream",
      ...(message.properties.messageId ? { messageId: message.properties.messageId } : {}),
      headers: {
        ...(message.properties.headers ?? {}),
        "x-dead-letter-reason": reasonCode,
        "x-dead-letter-detail": reason.slice(0, 500),
      },
    },
  );
  channel.ack(message);
}

async function retryMessage(
  channel: ConfirmChannel,
  message: ConsumeMessage,
  reason: string,
): Promise<void> {
  const attempts = retryCount(message.properties.headers?.["x-retry-count"]);
  if (attempts >= MAX_INGESTION_RETRIES) {
    await deadLetterMessage(channel, message, "INGESTION_RETRIES_EXHAUSTED", reason);
    return;
  }
  await queueConfirmed(channel, QUEUES.retry, message.content, {
    persistent: true,
    contentType: message.properties.contentType ?? "application/json",
    ...(message.properties.messageId ? { messageId: message.properties.messageId } : {}),
    headers: {
      ...(message.properties.headers ?? {}),
      "x-retry-count": attempts + 1,
      "x-last-error": reason.slice(0, 500),
    },
  });
  channel.ack(message);
}

export async function consumeEvent(
  channel: ConfirmChannel,
  message: ConsumeMessage,
): Promise<void> {
  let envelope: EventEnvelope;
  try {
    const raw = JSON.parse(message.content.toString("utf8")) as unknown;
    const parsed = EventEnvelopeSchema.safeParse(raw);
    if (!parsed.success) throw new PermanentEventError("INVALID_EVENT_ENVELOPE", "Event envelope validation failed.");
    envelope = parsed.data;
  } catch (error: unknown) {
    const permanent = error instanceof PermanentEventError
      ? error
      : new PermanentEventError("INVALID_EVENT_ENVELOPE", "Message body is not a valid JSON event envelope.");
    await deadLetterMessage(channel, message, permanent.code, permanent.message);
    return;
  }

  const checksum = eventEnvelopeChecksum(envelope);
  try {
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
      if (typeof error !== "object" || error === null || !("code" in error) ||
        (error as { code?: unknown }).code !== 11000) throw error;
      const existing = await EventInboxModel.findOne({
        sourceSystem: envelope.source.system,
        idempotencyKey: envelope.idempotencyKey,
      }).lean().exec();
      if (record(existing).payloadChecksum !== checksum) {
        throw new PermanentEventError("IDEMPOTENCY_CONFLICT", "The idempotency key was already used for a different event.");
      }
    }
    channel.ack(message);
  } catch (error: unknown) {
    if (error instanceof PermanentEventError) {
      await deadLetterMessage(channel, message, error.code, error.message);
      return;
    }
    await retryMessage(channel, message, errorSummary(error));
  }
}

async function claimMongoOutbox(): Promise<MongoOutboxRow[]> {
  const model = await mongoOutboxModel();
  const rows: MongoOutboxRow[] = [];
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + OUTBOX_LEASE_SECONDS * 1_000);
  for (let index = 0; index < OUTBOX_BATCH_SIZE; index += 1) {
    const row = await model.findOneAndUpdate({
      $or: [
        { status: { $in: ["PENDING", "RETRY"] }, $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] },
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

async function retryMongoOutbox(row: MongoOutboxRow, error: unknown, code: string): Promise<void> {
  const model = await mongoOutboxModel();
  await model.updateOne({ _id: row._id, status: "PUBLISHING" }, {
    $set: {
      status: "RETRY",
      nextAttemptAt: new Date(Date.now() + outboxRetryDelaySeconds(row.attempts) * 1_000),
      lastErrorCode: code,
      lastErrorSummary: errorSummary(error),
    },
  }).exec();
}

async function deadLetterMongoOutbox(channel: ConfirmChannel, row: MongoOutboxRow, error: unknown): Promise<void> {
  await publishConfirmed(channel, EXCHANGES.dlx, "dlq.event-outbox", Buffer.from(JSON.stringify({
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
  })), {
    persistent: true,
    contentType: "application/json",
    messageId: row._id,
    headers: { "x-dead-letter-reason": "MONGO_OUTBOX_PUBLISH_FAILED" },
  });
  const model = await mongoOutboxModel();
  await model.updateOne({ _id: row._id, status: "PUBLISHING" }, {
    $set: { status: "DEAD_LETTER", nextAttemptAt: null, lastErrorCode: "PUBLISH_RETRIES_EXHAUSTED", lastErrorSummary: errorSummary(error) },
  }).exec();
}

async function publishMongoOutboxRow(channel: ConfirmChannel, row: MongoOutboxRow): Promise<void> {
  let envelope: EventEnvelope;
  try {
    envelope = createMongoEnvelope(row);
  } catch (error: unknown) {
    await deadLetterMongoOutbox(channel, row, error);
    return;
  }

  try {
    await publishConfirmed(channel, EXCHANGES.events, envelope.eventType, Buffer.from(JSON.stringify(envelope)), {
      persistent: true,
      contentType: "application/json",
      messageId: envelope.eventId,
      correlationId: envelope.correlationId,
    });
  } catch (error: unknown) {
    if (row.attempts >= MAX_OUTBOX_ATTEMPTS) {
      try {
        await deadLetterMongoOutbox(channel, row, error);
      } catch (deadLetterError: unknown) {
        await retryMongoOutbox(row, deadLetterError, "DLQ_PUBLISH_FAILED");
        throw deadLetterError;
      }
    } else {
      await retryMongoOutbox(row, error, "PUBLISH_FAILED");
    }
    return;
  }

  const model = await mongoOutboxModel();
  await model.updateOne({ _id: row._id, status: "PUBLISHING" }, {
    $set: { status: "PUBLISHED", publishedAt: new Date(), nextAttemptAt: null, lastErrorCode: null, lastErrorSummary: null },
  }).exec();
}

export async function publishPendingMongoOutbox(channel: ConfirmChannel): Promise<void> {
  const rows = await claimMongoOutbox();
  for (const row of rows) {
    try {
      await publishMongoOutboxRow(channel, row);
    } catch (error: unknown) {
      process.stderr.write("Mongo outbox delivery update failed for " + row._id + ": " + errorSummary(error) + "\n");
    }
  }
}
