import { createHash } from "node:crypto";
import type { ConfirmChannel, ConsumeMessage, Options } from "amqplib";
import type { Pool } from "pg";
import { EventEnvelopeSchema, type EventEnvelope } from "@edumonitor/contracts";
import { eventEnvelopeChecksum, outboxRetryDelaySeconds, EXCHANGES, QUEUES } from "@edumonitor/messaging";

type OutboxRow = {
  id: string;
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

type InboxRow = { payloadChecksum: string };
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

type MongoOutboxModel = typeof import("@edumonitor/database")["EventOutboxModel"];
let mongoOutboxModelPromise: Promise<MongoOutboxModel> | undefined;

async function mongoOutboxModel(): Promise<MongoOutboxModel> {
  mongoOutboxModelPromise ??= import("@edumonitor/database").then((database) => database.EventOutboxModel);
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
  pool: Pool,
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
    const inserted = await pool.query<{ id: string }>(
      "INSERT INTO eventing.event_inbox " +
        "(source_system, source_event_id, event_type, event_version, idempotency_key, correlation_id, occurred_at, payload, payload_checksum, status) " +
        "VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, 'RECEIVED') " +
        "ON CONFLICT (source_system, idempotency_key) DO NOTHING RETURNING id",
      [
        envelope.source.system,
        envelope.eventId,
        envelope.eventType,
        envelope.eventVersion,
        envelope.idempotencyKey,
        envelope.correlationId,
        envelope.occurredAt,
        JSON.stringify(envelope.payload),
        checksum,
      ],
    );
    if (inserted.rows.length === 0) {
      const existing = await pool.query<InboxRow>(
        "SELECT payload_checksum AS \"payloadChecksum\" FROM eventing.event_inbox WHERE source_system = $1 AND idempotency_key = $2",
        [envelope.source.system, envelope.idempotencyKey],
      );
      if (existing.rows[0]?.payloadChecksum !== checksum) {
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

async function claimOutbox(pool: Pool): Promise<OutboxRow[]> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const claimed = await client.query<OutboxRow>(
      "SELECT id, aggregate_type AS \"aggregateType\", aggregate_id AS \"aggregateId\", event_type AS \"eventType\", " +
        "event_version AS \"eventVersion\", idempotency_key AS \"idempotencyKey\", correlation_id AS \"correlationId\", " +
        "occurred_at AS \"occurredAt\", created_at AS \"createdAt\", source_system AS \"sourceSystem\", " +
        "source_integration_id AS \"sourceIntegrationId\", source_school_id AS \"sourceSchoolId\", payload, attempts " +
        "FROM eventing.event_outbox " +
        "WHERE ((status IN ('PENDING', 'RETRY') AND (next_attempt_at IS NULL OR next_attempt_at <= now())) " +
        "OR (status = 'PUBLISHING' AND (next_attempt_at IS NULL OR next_attempt_at <= now()))) " +
        "ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED",
      [OUTBOX_BATCH_SIZE],
    );
    if (claimed.rows.length > 0) {
      await client.query(
        "UPDATE eventing.event_outbox SET status = 'PUBLISHING', attempts = attempts + 1, " +
          "next_attempt_at = now() + ($2::int * interval '1 second') WHERE id = ANY($1::uuid[])",
        [claimed.rows.map((row) => row.id), OUTBOX_LEASE_SECONDS],
      );
    }
    await client.query("COMMIT");
    return claimed.rows.map((row) => ({ ...row, attempts: row.attempts + 1 }));
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function createEnvelope(row: OutboxRow): EventEnvelope {
  return EventEnvelopeSchema.parse({
    eventId: row.id,
    eventType: row.eventType,
    eventVersion: row.eventVersion,
    occurredAt: row.occurredAt.toISOString(),
    producedAt: row.createdAt.toISOString(),
    source: {
      system: row.sourceSystem,
      ...(row.sourceIntegrationId ? { integrationId: row.sourceIntegrationId } : {}),
      ...(row.sourceSchoolId ? { schoolId: row.sourceSchoolId } : {}),
    },
    correlationId: row.correlationId ?? row.id,
    idempotencyKey: row.idempotencyKey,
    payload: row.payload,
  });
}

async function deadLetterOutbox(
  channel: ConfirmChannel,
  row: OutboxRow,
  error: unknown,
): Promise<void> {
  const message = Buffer.from(JSON.stringify({
    source: "event-outbox",
    outboxId: row.id,
    attempts: row.attempts,
    deadLetteredAt: new Date().toISOString(),
    reason: errorSummary(error),
    event: {
      eventId: row.id,
      eventType: row.eventType,
      eventVersion: row.eventVersion,
      aggregateType: row.aggregateType,
      aggregateId: row.aggregateId,
      payload: row.payload,
    },
  }));
  await publishConfirmed(channel, EXCHANGES.dlx, "dlq.event-outbox", message, {
    persistent: true,
    contentType: "application/json",
    messageId: row.id,
    headers: { "x-dead-letter-reason": "OUTBOX_PUBLISH_FAILED" },
  });
}

async function retryOutbox(pool: Pool, row: OutboxRow, error: unknown, code: string): Promise<void> {
  await pool.query(
    "UPDATE eventing.event_outbox SET status = 'RETRY', next_attempt_at = now() + ($2::int * interval '1 second'), " +
      "last_error_code = $3, last_error_summary = $4 WHERE id = $1",
    [row.id, outboxRetryDelaySeconds(row.attempts), code, errorSummary(error)],
  );
}

async function deadLetterOutboxAndUpdate(
  channel: ConfirmChannel,
  pool: Pool,
  row: OutboxRow,
  error: unknown,
): Promise<void> {
  try {
    await deadLetterOutbox(channel, row, error);
  } catch (deadLetterError: unknown) {
    await retryOutbox(pool, row, deadLetterError, "DLQ_PUBLISH_FAILED");
    throw deadLetterError;
  }
  await pool.query(
    "UPDATE eventing.event_outbox SET status = 'DEAD_LETTER', next_attempt_at = NULL, " +
      "last_error_code = 'PUBLISH_RETRIES_EXHAUSTED', last_error_summary = $2 WHERE id = $1",
    [row.id, errorSummary(error)],
  );
}

async function publishOutboxRow(channel: ConfirmChannel, pool: Pool, row: OutboxRow): Promise<void> {
  let envelope: EventEnvelope;
  try {
    envelope = createEnvelope(row);
  } catch (error: unknown) {
    await deadLetterOutboxAndUpdate(channel, pool, row, error);
    return;
  }

  try {
    await publishConfirmed(
      channel,
      EXCHANGES.events,
      envelope.eventType,
      Buffer.from(JSON.stringify(envelope)),
      {
        persistent: true,
        contentType: "application/json",
        messageId: envelope.eventId,
        correlationId: envelope.correlationId,
      },
    );
  } catch (error: unknown) {
    if (row.attempts >= MAX_OUTBOX_ATTEMPTS) {
      await deadLetterOutboxAndUpdate(channel, pool, row, error);
    } else {
      await retryOutbox(pool, row, error, "PUBLISH_FAILED");
    }
    return;
  }

  await pool.query(
    "UPDATE eventing.event_outbox SET status = 'PUBLISHED', published_at = now(), next_attempt_at = NULL, " +
      "last_error_code = NULL, last_error_summary = NULL WHERE id = $1",
    [row.id],
  );
}

export async function publishPendingOutbox(channel: ConfirmChannel, pool: Pool): Promise<void> {
  const rows = await claimOutbox(pool);
  for (const row of rows) {
    try {
      await publishOutboxRow(channel, pool, row);
    } catch (error: unknown) {
      process.stderr.write("Outbox delivery update failed for " + row.id + ": " + errorSummary(error) + "\n");
    }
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
