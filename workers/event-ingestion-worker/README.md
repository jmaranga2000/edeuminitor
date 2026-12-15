# event-ingestion-worker

Consumes versioned event envelopes from the durable event-ingestion queue, stores them in the MongoDB event inbox, and acknowledges only after the idempotency check. It publishes the transactional MongoDB outbox with publisher confirms, retry backoff, expiring leases, and dead-letter handling.

The worker requires `MONGODB_URI` (a replica set) and `RABBITMQ_URL`. It stores its inbox and publishes the transactional MongoDB outbox through Mongoose. Install MongoDB indexes with `npm run db:migrate` before enabling the worker. Delivery is at least once, and consumers must use the event idempotency key for business deduplication.
