# Messaging package

The package declares EduMonitor's durable topic exchanges and the event-ingestion, retry, and dead-letter queues. It also provides versioned envelope validation, canonical checksums, and transactional outbox insertion. Broker credentials come only from environment variables or a secret manager.

The event-ingestion worker stores accepted envelopes in the durable inbox before acknowledging them. Duplicate deliveries with the same source and idempotency key are ignored only when their checksums match; conflicting reuses go to the dead-letter queue. Transient database failures are republished to the retry queue with bounded retries.

Services should call `enqueueOutboxEvent` with the same PostgreSQL transaction client used for their domain write. The worker claims due outbox rows with leases, publishes with RabbitMQ confirms, and retries failed sends with capped exponential backoff. Delivery is at-least-once: consumers must remain idempotent, including around a broker confirmation followed by a database update failure.

Run focused checks with `npm run test --workspace=@edumonitor/messaging` and typecheck/build the worker and any service using the outbox helper. Live broker and database recovery tests require the local infrastructure.
