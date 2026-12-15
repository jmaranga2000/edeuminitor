import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import type { ChannelModel, ConfirmChannel } from "amqplib";
import { connectRabbitMq, declareMessagingTopology, QUEUES } from "@edumonitor/messaging";
import { consumeEvent, publishPendingMongoOutbox } from "../../../workers/event-ingestion-worker/src/event-worker.js";

@Injectable()
export class EventIngestionRuntime implements OnModuleInit, OnModuleDestroy {
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;
  private publishTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private publishing = false;
  private stopping = false;
  private rabbitUrl = "";

  async onModuleInit(): Promise<void> {
    if (process.env.EDUMONITOR_BACKGROUND_WORKERS !== "true") return;
    const rabbitUrl = process.env.RABBITMQ_URL;
    if (!rabbitUrl) throw new Error("RABBITMQ_URL is required when EDUMONITOR_BACKGROUND_WORKERS=true.");

    this.rabbitUrl = rabbitUrl;
    await this.connectWorker();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    this.clearTimers();
    await this.channel?.close().catch((error: unknown) => this.logError("Could not close the RabbitMQ channel", error));
    await this.connection?.close().catch((error: unknown) => this.logError("Could not close the RabbitMQ connection", error));
  }

  private async connectWorker(): Promise<void> {
    if (this.stopping) return;
    try {
      const connection = await connectRabbitMq(this.rabbitUrl);
      this.connection = connection;
      const channel = await connection.createConfirmChannel();
      this.channel = channel;
      await declareMessagingTopology(channel);
      await channel.consume(QUEUES.ingestion, (message) => {
        if (!message) return;
        void consumeEvent(channel, message).catch((error: unknown) => {
          this.logError("Event consumer failed", error);
          try { channel.nack(message, false, true); }
          catch (ackError: unknown) { this.logError("Could not requeue an unhandled event", ackError); }
        });
      }, { noAck: false });

      this.publishTimer = setInterval(() => {
        if (this.publishing || this.stopping) return;
        this.publishing = true;
        void Promise.all([
          publishPendingMongoOutbox(channel),
        ]).catch((error: unknown) => this.logError("Outbox publisher failed", error))
          .finally(() => { this.publishing = false; });
      }, 1_000);

      connection.on("error", (error: unknown) => this.logError("RabbitMQ connection error", error));
      channel.on("error", (error: unknown) => this.logError("RabbitMQ channel error", error));
      connection.on("close", () => this.scheduleReconnect(connection, channel));
      channel.on("close", () => this.scheduleReconnect(connection, channel));
    } catch (error: unknown) {
      this.logError("Could not start the event runtime; retrying", error);
      this.scheduleReconnect(this.connection, this.channel);
    }
  }

  private scheduleReconnect(connection: ChannelModel | null, channel: ConfirmChannel | null): void {
    if (this.stopping || this.reconnectTimer) return;
    this.logError("RabbitMQ worker disconnected; reconnecting in five seconds", null);
    this.clearTimers();
    if (this.connection === connection) this.connection = null;
    if (this.channel === channel) this.channel = null;
    void channel?.close().catch(() => undefined);
    void connection?.close().catch(() => undefined);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectWorker();
    }, 5_000);
  }

  private clearTimers(): void {
    if (this.publishTimer) clearInterval(this.publishTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.publishTimer = null;
    this.reconnectTimer = null;
  }

  private logError(context: string, error: unknown): void {
    const detail = error instanceof Error ? error.message.slice(0, 400) : "Unknown worker error.";
    process.stderr.write(context + ": " + detail + "\n");
  }
}
