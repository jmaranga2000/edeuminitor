# Architecture Decisions

## ADR-0001: Separate national monitor from EduCBE
Status: Accepted. EduMonitor is a separate application and data platform. EduCBE stays authoritative for school operations. Data is exchanged through authenticated APIs/events; direct database access is forbidden.

## ADR-0002: Domain-owned PostgreSQL schemas and native pg
Status: Accepted. Use PostgreSQL/PostGIS with parameterized SQL through the native pg driver. Services own schemas and migrations. No ORM is introduced.

## ADR-0003: Durable asynchronous integration
Status: Accepted. Use transactional outbox/inbox plus RabbitMQ durable topic exchanges, publisher confirms, manual acknowledgements, retry queues, and DLQ recovery. HTTP requests are never held open inside source DB transactions.

## ADR-0004: Missingness and financial recognition are explicit
Status: Accepted. Missing data is null with a status, not zero. Only confirmed transactions count as recognized collections. Refunds, reversals, and adjustments remain linked to source facts.

## ADR-0005: Geography and government authorization are server-enforced
Status: Accepted. Official boundary data is imported into PostGIS; geographic scope checks occur in backend/database query paths. No hardcoded frontend boundaries or school datasets.

## ADR-0006: No production data or secrets in the foundation
Status: Accepted. The initial repository contains no production credentials, domains, real school records, or simulated integrations. External dependencies are tracked until supplied and approved.
