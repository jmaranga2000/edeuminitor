import { handleCallback } from "@vercel/queue";
import { initializeMongo } from "@/shared/database";
import { publishPendingMongoOutbox } from "@/workers/event-ingestion/managed-queue";

export const runtime = "nodejs";

export const POST = handleCallback(async () => {
  await initializeMongo("edumonitor-outbox-publisher");
  await publishPendingMongoOutbox();
});
