# EduMonitor Kenya Architecture

## Decision

EduMonitor is a Next.js modular monolith. The App Router serves the government portal and the versioned `/api/v1/*` API in one Vercel project. API route handlers call domain services directly; there is no NestJS server or separately deployed domain API.

## Runtime topology

- **Portal and API:** Next.js App Router in `src/app/`; API handlers are under `/api/v1/*`.
- **Domain services:** school registry, geography, integrations, attendance, enrollment, staff, and finance in `src/domains/`.
- **Background events:** MongoDB transactional outbox, Vercel Queues consumers, and a Vercel Schedule for outbox recovery. No persistent consumer runs in a Next.js function.
- **Infrastructure:** MongoDB and Vercel-managed Queues/Schedules. Keycloak, Redis, RabbitMQ, and external OIDC are not runtime dependencies.

## Data ownership and storage

MongoDB through Mongoose stores government users and roles, sessions, rate limits, registry, geography, integrations, monitoring, finance snapshots, audit records, and event inbox/outbox data. MongoDB transactions protect registry reviews, ingestion receipts, audit writes, and outbox insertion.

EduCBE remains independently deployed and owns operational school-management data. Approved school systems publish authorized facts to EduMonitor through versioned APIs/events or scheduled source adapters. EduMonitor never reads a school database directly.

## Request flow

1. The portal and approved integration clients call the Next.js `/api/v1/*` routes.
2. The API resolves opaque browser sessions from MongoDB and reloads the current RBAC principal.
3. Route authorization enforces permissions, MFA state, and CSRF/origin checks; machine-token routes independently validate integration scopes and rate limits.
4. Route handlers validate inputs and call domain services directly.
5. Services apply scope checks and persist domain data, receipts, audit records, and outbox events within MongoDB transactions.
6. Successful event-producing requests schedule a best-effort post-response outbox publish. Vercel Queues delivers envelopes at least once; consumers deduplicate into the MongoDB inbox.
7. A Vercel Schedule periodically triggers outbox recovery if post-response publishing is interrupted. Failed or poison messages are sent to a dead-letter topic.

## Security

Government users have local email/password accounts. Passwords use scrypt; the portal never stores credentials in browser storage. Opaque 256-bit session identifiers are stored in MongoDB, with a 30-minute idle timeout and an 8-hour absolute lifetime. Session-version checks invalidate sessions after account access or password changes. SameSite cookies, exact-origin checks, CSRF tokens, per-IP/email rate limits, audit records, and geographic RBAC scopes protect human routes. National and integration administrators must enroll TOTP; the secret is encrypted with `AUTH_ENCRYPTION_KEY`.

Integration clients use separate short-lived OAuth tokens and scopes. Secrets are stored as verifiers or encrypted values backed by KMS in production; plaintext secrets are shown only at provisioning and never logged. Webhooks use signed payloads, bounded timestamps, and a destination policy that prevents SSRF and DNS rebinding.

Production MongoDB must run as a replica set because transactional registry and ingestion writes depend on transactions.

## Reliability and operations

Migrations run as controlled operator commands with checksums and an advisory lock, not automatically during every application startup. Vercel Queues currently provides at-least-once delivery with bounded message retention; consumers remain idempotent and dead-lettered events require operational review. The Schedule is a recovery path, not a persistent worker. Queue-triggered jobs require Vercel's managed runtime and are not emulated by plain `next dev`.

## Not part of this change

- Existing PostgreSQL migration files are historical artifacts and are not part of the EduMonitor runtime.
- EduCBE remains an external source system.
- Geography and school records remain empty until an approved official dataset is supplied.
- Reporting dashboards, callback/pull integration paths, reconciliation execution, and placeholder background workers remain unfinished.
- Production domains, cloud region, data localization, DPIA, KMS, SLOs, backup targets, and government acceptance remain subject to documented approvals.
