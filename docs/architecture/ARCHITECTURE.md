# EduMonitor Kenya Architecture

## Decision

EduMonitor is a modular monolith. A single NestJS API process hosts government authentication, integrations, school registry, geography, attendance, enrollment, staff, and finance. The Next.js government portal is its web client and remains a separate frontend deployment. Domain modules share one application lifecycle and call each other through injected services rather than HTTP proxy requests.

The existing apps/api-gateway package is the monolith host and preserves the versioned API routes. Its module registers domain controllers and services directly; proxy controllers are not part of the running application.

## Runtime topology

- **Government portal:** Next.js UI in `src/app/`, deployed as the web client.
- **Monolith API:** one NestJS application in apps/api-gateway/, listening on the existing API port and v1 prefix.
- **Domain modules:** controllers and services in the attendance, enrollment, staff, finance, integration, school-registry, and geospatial source folders are composed directly into the monolith. Those folders are source modules, not separate runtime applications.
- **Background event processing:** the event-ingestion consumer and MongoDB outbox publisher can run in the API process when EDUMONITOR_BACKGROUND_WORKERS=true; RabbitMQ remains a durable broker.
- **Shared infrastructure:** MongoDB, Redis, and RabbitMQ. There is no Keycloak or external OIDC dependency.

## Data ownership and storage

All EduMonitor application records use MongoDB through Mongoose, including government users and roles, school registry, geography, integrations, monitoring, finance snapshots, audit logs, and event inbox/outbox records. MongoDB transactions protect multi-document registry reviews, integration ingestion receipts, audit writes, and outbox insertion.

EduCBE remains independently deployed and owns operational school-management data. Approved school systems publish authorized facts to EduMonitor through versioned APIs/events or scheduled source adapters. EduMonitor never reads a school database directly.

## Request flow

1. The government portal calls the monolith API using the existing v1 routes.
2. The session middleware resolves the opaque browser session from Redis, reloads the current user, and attaches the RBAC principal and geographic scopes.
3. The global permission guard checks the route permission, MFA state for privileged roles, and CSRF/origin values for unsafe requests.
4. A route controller validates input and calls its domain service directly.
5. The service applies scope/permission checks and reads or writes its repository.
6. Accepted monitoring writes persist domain data, idempotency receipts, sync logs, integration health, and event outbox records in the same MongoDB transaction.
7. When enabled, the in-process event runtime publishes outbox records with confirms and consumes durable events.

School integration clients authenticate with OAuth 2.0 Client Credentials. Machine-token guards validate their scopes independently of government sessions. Internal service-to-service signed headers are not needed for in-process module calls.

## Security

Government users have local email/password accounts. Passwords are hashed with scrypt; the portal never stores credentials in browser storage. Opaque 256-bit session identifiers are stored in Redis, with a 30-minute idle timeout and an 8-hour absolute lifetime. Session-version checks invalidate all sessions after account access or password changes. SameSite cookies, exact-origin checks, CSRF tokens, per-IP/email login rate limits, audited access changes, and geographic RBAC scopes protect human routes. National and integration administrators must enroll a TOTP authenticator; its secret is encrypted with the configured AUTH_ENCRYPTION_KEY.

Integration clients use separate short-lived OAuth tokens and scopes. Secrets are stored as verifiers or encrypted values backed by KMS in production; plaintext secrets are shown only at provisioning and never logged. Webhooks use signed payloads, bounded timestamps, replay protection, and a destination policy that prevents SSRF.

The monolith runs the government principal guard once at application scope and shares one Redis client and one Mongoose connection across modules. Production MongoDB must run as a replica set because transactional registry and ingestion writes depend on sessions.

## Reliability and operations

Migrations run as controlled operator commands with checksums and an advisory lock, not automatically in every application startup. RabbitMQ uses durable exchanges/queues, publisher confirms, retries, inbox idempotency, and dead-letter handling. The event runtime is optional in local development; production deployments that accept event-producing writes must enable it and provide RABBITMQ_URL.

Deploy and scale the API as one unit. Horizontal replicas share Redis, MongoDB, and RabbitMQ. The embedded worker may run on multiple replicas because MongoDB outbox leases and inbox idempotency provide coordination. A future need for independent worker scaling can be addressed without splitting the domain API back into services.

## Not part of this change

- The Next.js portal remains a separately built web client.
- Existing PostgreSQL migration files are historical artifacts and are not part of the EduMonitor runtime.
- EduCBE remains an external source system.
- Geography and school records remain empty until an approved official dataset is supplied.
- Reporting dashboards, callback/pull integration paths, reconciliation execution, and placeholder background workers remain unfinished.
- Production domains, cloud region, data localization, DPIA, KMS, SLOs, backup targets, and government acceptance remain subject to documented approvals.
