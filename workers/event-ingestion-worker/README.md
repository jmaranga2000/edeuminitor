# event-ingestion-worker

Consumes versioned event envelopes from the durable event-ingestion queue, inserts them into the PostgreSQL event inbox, and acknowledges only after database processing. It publishes both the existing PostgreSQL outbox and the MongoDB monitoring-ingestion outbox with publisher confirms, retry backoff, expiring leases, and dead-letter handling.

The worker requires `DATABASE_URL`, `MONGODB_URI` (a replica set), and `RABBITMQ_URL`. Ingestion writes create their MongoDB outbox event in the same transaction as the monitoring record, receipt, and sync log. The MongoDB indexes are installed by the explicit deployment migration; the worker does not create indexes or migrate data at startup. Delivery is at least once, and consumers must use the event idempotency key for business deduplication.
