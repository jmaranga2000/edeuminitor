import "dotenv/config";
import type { ConfirmChannel, ChannelModel } from "amqplib";
import { closeMongo, connectMongo, createDatabasePool } from "@edumonitor/database";
import { connectRabbitMq, declareMessagingTopology, QUEUES } from "@edumonitor/messaging";
import { consumeEvent, publishPendingMongoOutbox, publishPendingOutbox } from "./event-worker.js";

function rabbitUrl(): string {
  const url = process.env.RABBITMQ_URL;
  if (!url) throw new Error("RABBITMQ_URL is required.");
  return url;
}

function logError(context: string, error: unknown): void {
  const detail = error instanceof Error ? error.message.slice(0, 400) : "Unknown worker error.";
  process.stderr.write(context + ": " + detail + "\n");
}

async function main(): Promise<void> {
  const pool = createDatabasePool({ applicationName: "edumonitor-event-ingestion-worker" });
  let connection: ChannelModel | null = null;
  let channel: ConfirmChannel | null = null;
  try {
    await connectMongo("edumonitor-event-ingestion-worker");
    connection = await connectRabbitMq(rabbitUrl());
    const workerConnection = connection;
    channel = await workerConnection.createConfirmChannel();
    const workerChannel = channel;
    await declareMessagingTopology(workerChannel);
    await workerChannel.consume(
      QUEUES.ingestion,
      (message) => {
        if (!message) return;
        void consumeEvent(workerChannel, pool, message).catch((error: unknown) => {
          logError("Event consumer failed", error);
          try {
            workerChannel.nack(message, false, true);
          } catch (ackError: unknown) {
            logError("Could not requeue an unhandled event", ackError);
          }
        });
      },
      { noAck: false },
    );

    let publishing = false;
    let shuttingDown = false;
    const timer = setInterval(() => {
      if (publishing || shuttingDown) return;
      publishing = true;
      void Promise.all([
        publishPendingOutbox(workerChannel, pool),
        publishPendingMongoOutbox(workerChannel),
      ])
        .catch((error: unknown) => logError("Outbox publisher failed", error))
        .finally(() => { publishing = false; });
    }, 1_000);

    const stop = async (exitCode: number): Promise<void> => {
      if (shuttingDown) return;
      shuttingDown = true;
      process.exitCode = exitCode;
      clearInterval(timer);
      await workerChannel.close().catch((error: unknown) => logError("Could not close the RabbitMQ channel", error));
      await workerConnection.close().catch((error: unknown) => logError("Could not close the RabbitMQ connection", error));
      await pool.end().catch((error: unknown) => logError("Could not close the database pool", error));
      await closeMongo().catch((error: unknown) => logError("Could not close MongoDB", error));
    };

    workerConnection.on("error", (error: unknown) => logError("RabbitMQ connection error", error));
    workerConnection.on("close", () => {
      if (!shuttingDown) {
        logError("RabbitMQ connection closed", new Error("The worker will exit for process-manager restart."));
        void stop(1);
      }
    });
    workerChannel.on("error", (error: unknown) => logError("RabbitMQ channel error", error));
    workerChannel.on("close", () => {
      if (!shuttingDown) {
        logError("RabbitMQ channel closed", new Error("The worker will exit for process-manager restart."));
        void stop(1);
      }
    });
    pool.on("error", (error: Error) => logError("Database pool error", error));
    process.once("SIGINT", () => { void stop(0); });
    process.once("SIGTERM", () => { void stop(0); });
  } catch (error: unknown) {
    if (channel) await channel.close().catch((closeError: unknown) => logError("Could not close the RabbitMQ channel", closeError));
    if (connection) await connection.close().catch((closeError: unknown) => logError("Could not close the RabbitMQ connection", closeError));
    await pool.end().catch((closeError: unknown) => logError("Could not close the database pool", closeError));
    await closeMongo().catch((closeError: unknown) => logError("Could not close MongoDB", closeError));
    throw error;
  }
}

void main().catch((error: unknown) => {
  logError("Event ingestion worker failed", error);
  process.exitCode = 1;
});
