import { connect, type Channel, type ChannelModel } from "amqplib";

export const EXCHANGES = {
  events: "edumonitor.events",
  commands: "edumonitor.commands",
  webhooks: "edumonitor.webhooks",
  dlx: "edumonitor.dlx",
} as const;

export const QUEUES = {
  ingestion: "event-ingestion.events",
  retry: "event-ingestion.retry",
  deadLetter: "event-ingestion.dlq",
} as const;

export async function connectRabbitMq(url: string): Promise<ChannelModel> {
  if (!url.trim()) throw new Error("RABBITMQ_URL is required.");
  return await connect(url);
}

export async function declareMessagingTopology(channel: Channel): Promise<void> {
  await channel.assertExchange(EXCHANGES.events, "topic", { durable: true });
  await channel.assertExchange(EXCHANGES.commands, "topic", { durable: true });
  await channel.assertExchange(EXCHANGES.webhooks, "topic", { durable: true });
  await channel.assertExchange(EXCHANGES.dlx, "topic", { durable: true });

  await channel.assertQueue(QUEUES.deadLetter, { durable: true });
  await channel.bindQueue(QUEUES.deadLetter, EXCHANGES.dlx, "dlq.#");

  await channel.assertQueue(QUEUES.retry, {
    durable: true,
    arguments: {
      "x-message-ttl": 30_000,
      "x-dead-letter-exchange": EXCHANGES.events,
      "x-dead-letter-routing-key": "event.ingestion.retry",
    },
  });

  await channel.assertQueue(QUEUES.ingestion, {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": EXCHANGES.dlx,
      "x-dead-letter-routing-key": "dlq.event-ingestion",
    },
  });
  await channel.bindQueue(QUEUES.ingestion, EXCHANGES.events, "#");
  await channel.prefetch(20);
}
