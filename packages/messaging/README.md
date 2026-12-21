# Messaging package

The package provides versioned event envelope validation, canonical checksums, and transactional MongoDB outbox insertion. Vercel Queues handles delivery and retries for the Next.js deployment.

The event-ingestion consumer stores accepted envelopes in the MongoDB inbox before acknowledging them. Duplicate deliveries with the same source and idempotency key are ignored only when their checksums match; conflicting reuses are sent to the dead-letter topic. Transient database failures are retried with bounded backoff.

Services call `enqueueMongoOutboxEvent` with the same MongoDB transaction used for their domain write. The publisher claims due outbox rows with expiring leases and stable queue idempotency keys. Delivery is at-least-once: consumers must remain idempotent, including when a queue publish succeeds but updating the outbox row fails.

Queue consumers run as private Vercel Functions and are triggered by Vercel Queues. Local queue-trigger testing requires a linked Vercel project and `vercel dev`; ordinary Next.js development does not emulate queue triggers.
