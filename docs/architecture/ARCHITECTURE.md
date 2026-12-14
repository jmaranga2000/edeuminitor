# EduMonitor Kenya Architecture

## Context and boundaries

EduMonitor is an independent government monitoring platform. EduCBE remains independently deployed and owns operational school-management data. Approved school systems publish authorized facts to EduMonitor through versioned APIs/events or scheduled pull synchronization. EduMonitor never reads the EduCBE database directly. Other approved school-management systems use the same adapter boundary.

## Deployable components

- Government frontend: Next.js App Router UI in the root `app/` workspace. It calls the API gateway only and has no direct database access.
- API gateway: NestJS edge for routing, OIDC, integration OAuth, request validation, rate limits, and correlation IDs.
- Domain services: registry/geography, integrations, attendance, enrollment, staff, finance, analytics, notification, and audit. Each owns its schema and database role.
- Workers: event ingestion, aggregation, reconciliation, webhook delivery, report generation, and dead-letter recovery.
- Shared packages: API/event contracts, database migration support, auth, messaging, security, validation, observability, logger, geo, and testing utilities.

Services may share one PostgreSQL cluster initially, but have isolated schemas and least-privilege roles. Cross-service table writes are prohibited; APIs and events are the boundary.

## Phase 2 implementation status

Phase 1 established the monorepo, service schemas, local infrastructure, and operator migration tools. Phase 2 adds the school registry and approval workflow, scoped school and geography APIs, and the government registry screens. The gateway routes those APIs through permission guards. OIDC authentication and trusted signed principal propagation between the gateway and services remain Phase 3 work, so protected routes currently fail closed. Geography and school data are empty until the approved source dataset and identity configuration are available.

## Data flows

1. A school integration authenticates with OAuth 2.0 Client Credentials and a school-specific client identity.
2. API requests are validated, authorized for integration scopes, assigned an idempotency key, and written to the owning service inbox/outbox transactionally.
3. RabbitMQ durable topic messages deliver committed events to projections and workers. Consumers acknowledge only after durable processing; retries and DLQ preserve failures.
4. Aggregate projections power dashboards; raw transaction-level finance is restricted separately from summaries.
5. Reconciliation compares source identifiers and versions and records differences for human review. It never silently replaces source data.

## Data states and trust

Reported, verified, estimated, missing, delayed, rejected, and under-reconciliation are explicit states. Missing values remain null and are not converted to zero. Only confirmed payments count as recognized collections. Payments, refunds, reversals, and adjustments preserve their relationships and source identifiers.

## Security boundaries

Government users authenticate through Keycloak OIDC and are authorized by granular RBAC plus county/sub-county/ward scopes. Integration clients use separate short-lived OAuth tokens and scopes. Secrets are stored as verifiers or encrypted values backed by KMS in production; plaintext secrets are shown only at provisioning and never logged. Webhooks use signed payloads, bounded timestamps, replay protection, and a destination policy that prevents SSRF.

## Geography

PostGIS stores school points and verified administrative boundaries. The database is the source of geographic authorization and filtering. County/sub-county/ward names and coordinates must be loaded from a verified official dataset; no frontend geography constants are permitted.

## Reliability

Transactional outbox/inbox, idempotent consumers, persistent RabbitMQ messages, publisher confirms, manual acknowledgements, retry queues, and DLQs protect event delivery. Migrations run once through a controlled operator command with checksums and an advisory lock, not automatically in each application replica.

## Data volume and retention

Phase 1 does not partition high-volume tables because no pilot volumes, query profiles, or retention approvals were supplied. Before a pilot, benchmark attendance, finance, inbox/outbox, and audit growth; introduce partitioning with an explicit idempotency and foreign-key design where measurements justify it. Retention actions must be approved before they are scheduled.

## Production constraints

Domains, cloud region, data localization, data-sharing authority, DPIA, KMS, managed services, SLOs, backup targets, and government acceptance remain subject to documented approvals. Local Docker Compose is a development environment only.
