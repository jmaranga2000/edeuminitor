# Architecture Decisions

## ADR-0001: Separate national monitor from EduCBE
Status: Accepted. EduMonitor is a separate application and data platform. EduCBE stays authoritative for school operations. Data is exchanged through authenticated APIs/events; direct database access is forbidden.

## ADR-0002: Domain-owned PostgreSQL schemas and native pg
Status: Superseded. The current EduMonitor runtime uses MongoDB/Mongoose; PostgreSQL migration files are historical and are not an application runtime dependency.

## ADR-0008: MongoDB as the application data store
Status: Accepted. Store identity, registry, geography, integrations, monitoring, and event inbox/outbox data in MongoDB through Mongoose. MongoDB must run as a replica set where transactional writes are used.

## ADR-0003: Durable asynchronous integration
Status: Superseded. The original RabbitMQ design has been replaced by the Vercel-managed job runtime for the single Next.js deployment.

## ADR-0007: Managed event delivery in the Next.js deployment
Status: Accepted. Persist events in a MongoDB transactional outbox, publish them to Vercel Queues after the HTTP response, and run a Vercel Schedule as recovery. Queue consumers use at-least-once delivery, inbox idempotency, bounded retries, and a dead-letter topic. HTTP requests never wait for queue delivery inside source database transactions.

## ADR-0004: Missingness and financial recognition are explicit
Status: Accepted. Missing data is null with a status, not zero. Only confirmed transactions count as recognized collections. Refunds, reversals, and adjustments remain linked to source facts.

## ADR-0005: Geography and government authorization are server-enforced
Status: Accepted. Approved geography data is stored in MongoDB; geographic scope checks occur in backend/database query paths. No hardcoded frontend boundaries or school datasets.

## ADR-0006: No production data or secrets in the foundation
Status: Accepted. The initial repository contains no production credentials, domains, real school records, or simulated integrations. External dependencies are tracked until supplied and approved.
