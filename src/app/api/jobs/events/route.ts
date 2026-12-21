import { handleCallback } from "@vercel/queue";
import { initializeMongo } from "@/shared/database";
import { eventRetryDelay, processQueuedEvent } from "@/workers/event-ingestion/managed-queue";

export const runtime = "nodejs";

export const POST = handleCallback(async (payload, metadata) => {
  await initializeMongo("edumonitor-event-queue");
  await processQueuedEvent(payload, metadata);
}, {
  retry: (_error, metadata) => ({
    afterSeconds: eventRetryDelay(metadata.deliveryCount),
  }),
});
