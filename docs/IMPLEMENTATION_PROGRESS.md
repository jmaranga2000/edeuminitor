# Implementation Progress

Updated: 2026-12-15

## Architecture update — modular monolith

- [x] Replace the planned independently deployed domain APIs with one NestJS runtime that directly hosts government authentication, registry, geography, integrations, attendance, enrollment, staff, and finance modules.
- [x] Remove proxy controllers from the running API module; domain controllers now call their services in-process and retain the existing `v1` routes.
- [x] Share one Redis client and one Mongoose connection across the API modules; use MongoDB for all EduMonitor application data.
- [x] Add the event ingestion consumer and outbox publisher to the API lifecycle behind `EDUMONITOR_BACKGROUND_WORKERS=true`.
- [x] Consolidate dependencies and TypeScript settings into one root package and one root configuration.
- [x] Convert school registry, geography, and integration repositories to MongoDB/Mongoose; the approved geography dataset and existing-record migration remain pending.
- [ ] Implement the other worker placeholders as in-process scheduled modules when their domain logic is ready.

The portal and API use the same root dependency installation and are routed through one Vercel project. The EduCBE source applications remain independent external systems.

## Phase 1 — Project foundation

- [x] Create the Desktop monorepo layout and architecture documentation.
- [x] Configure one root npm package and one strict TypeScript configuration.
- [x] Create the Next.js government portal shell without fabricated dashboards.
- [x] Create the NestJS API monolith and health endpoint.
- [x] Configure local MongoDB replica-set, Redis, and RabbitMQ services; government sign-in no longer uses Keycloak.
- [x] Create the initial service-owned schema migrations, RBAC tables, geographic scopes, and append-only audit storage.
- [x] Add the native pg migration runner with checksums, ledger, transactions, and advisory locking.
- [x] Add idempotent system permission seeding and CI configuration.
- [x] Install dependencies from the root npm package and generate the npm package-lock.
- [x] Repair the MongoDB migration runner, local auth/session guards, portal level selection, and Windows test scripts found by source validation.
- [x] Add local infrastructure health checks for MongoDB, Redis, and RabbitMQ.
- [x] Make CI install from the committed lockfile and build deployable applications.
- [ ] Run Docker Compose services and migrations locally; Docker is not installed in the current environment.
- [ ] Configure CD and provision separate staging/production environments after hosting, cloud-region, and data-localisation decisions.

## Phase 2 — School registry and geography

- [x] Add versioned school registration, approval, review history, geographic coordinates, and integration status storage.
- [x] Add validated school and geography contracts, scoped service APIs, pagination, and duplicate checks.
- [x] Add school registry screens for draft creation, edits, submission, approval, rejection, and integration status.
- [x] Add registry search and filtering by geography, ownership, education level, instruction mode, approval, and operational status.
- [x] Add the scoped county/sub-county/ward browser and school point query API.
- [x] Add an operator-driven GeoJSON import path with SHA-256 manifest checks, PostGIS geometry validation, audit history, and actor permission checks.
- [ ] Import the official county, sub-county, ward, and boundary dataset after the user supplies and approves it.
- [x] Connect protected API routes to trusted Redis-session principals and signed service-to-service identity propagation.
- [ ] Bootstrap a local administrator and validate protected registry flows against MongoDB and Redis.
- [ ] Run live migrations, PostGIS import, and portal/service smoke checks against local infrastructure.

## Phase 3 — Identity and integration management

- [x] Implement EduMonitor-managed email/password authentication with no public registration, Redis-backed sessions, and local TOTP enrollment for privileged roles.
- [x] Implement scrypt password verification, TOTP MFA gates, Redis session state, CSRF protection, login rate limits, and signed internal principal context.
- [x] Implement government roles, permissions, geographic scope enforcement, scoped user provisioning, and access updates.
- [x] Implement school-specific OAuth client credentials, 15-minute signed tokens, credential rotation/revocation, scope enforcement, and callback signing/verification.
- [x] Build the integration dashboard for scoped school search, client provisioning/approval, credential rotation/revocation, callback management, and health visibility.
- [ ] Provision production secret management, HTTPS portal origin, AUTH_ENCRYPTION_KEY, and approved school callback URLs.
- [ ] Validate local government-user sessions, administrator MFA, and machine-client flows in the approved staging environment.

## Phase 4 — Messaging foundation

- [x] Declare durable topic exchanges and event-ingestion, retry, and dead-letter queue topology.
- [x] Define and validate versioned event envelope contracts; compute canonical payload checksums.
- [x] Implement transactional outbox insertion for school submission, approval, and rejection events.
- [x] Implement leased outbox publication with publisher confirms, bounded exponential retries, and terminal dead-letter handling.
- [x] Implement durable inbox insertion, idempotency conflict detection, confirmed retry/DLQ routing, and manual acknowledgements.
- [ ] Run live RabbitMQ publisher/consumer, retry, DLQ, and worker restart tests against infrastructure.

## Phase 5 — EduCBE integration

- [x] Define strict versioned push contracts for aggregate attendance, enrollment, staff, staff attendance, fee structures, transactions, and finance summaries.
- [x] Add scope-protected machine-token guards, shared Redis rate limiting, gateway routes, and live integration/school status checks.
- [x] Persist domain records and idempotency receipts transactionally; reject key reuse with changed payloads and preserve attendance corrections.
- [x] Enqueue a validated, school-scoped RabbitMQ event in the same MongoDB transaction as each accepted monitoring write.
- [x] Publish the MongoDB outbox with confirmed delivery, expiring leases, bounded retries, and dead-letter handling in the event worker.
- [x] Move integration credential, callback, sync-health, and audit persistence from PostgreSQL to the shared MongoDB store.
- [x] Record accepted inbound syncs and expose finance summaries through the monitoring API.
- [x] Add an OAuth client, aggregate mappers, an authenticated scheduled route, and a durable retrying snapshot outbox in both authorized source checkouts: MongoDB/Mongoose and PostgreSQL/Mongoose-compatible.
- [ ] Couple source-domain writes to source outbox records in the same transaction or add CDC; current source publishing is scheduled and eventually consistent.
- [ ] Approve the data-sharing mapping and validate push ingestion against the registered school integration and authorized sandbox.
- [ ] Implement EduMonitor-to-source scheduled pulls, signed callback consumption, and financial reconciliation execution.

## Phase 6 — Monitoring data services

- [x] Implement protected, geographically scoped student and staff attendance read APIs.
- [x] Implement protected enrollment snapshot list/detail APIs, preserving suppressed values.
- [x] Implement protected staff snapshot and staff-category APIs.
- [x] Implement protected fee structure, payment transaction, refund, reversal, and reconciliation read APIs.
- [x] Add shared bounded pagination/date filtering and gateway-to-service signed identity for the four domain services.
- [x] Convert Phase 6 read services and government gateway authentication/admin persistence to MongoDB/Mongoose.
- [x] Add machine-client writes for attendance, enrollment, staff, fee structures, transactions, and finance summaries.
- [ ] Implement financial reconciliation execution and review/resolution flows.
- [x] Migrate registry, geospatial, and event-processing application repositories from PostgreSQL to MongoDB.
- [ ] Connect service APIs to provisioned runtime environments and validate against MongoDB.

## Phase 7 — Government portal

- [x] Implement the government sign-in shell, school registry, geography browser, and integration management screens.
- [ ] Build national, county, sub-county, school, attendance, enrollment, staff, finance, map, and reporting dashboards on validated API data.
- [ ] Complete user-facing empty/loading/error states and role-specific dashboard navigation for all monitoring modules.

## Phase 8 — Production readiness

- [ ] Complete independent security and privacy reviews, performance/load tests, and backup/restore exercises.
- [ ] Provision an approved staging environment and validate service-to-service, identity, messaging, and integration flows.
- [ ] Complete data governance/DPIA approvals, pilot rollout, government acceptance, and production deployment.

## Validation status

The monolith API, event worker, database package, and geospatial package TypeScript checks pass after the MongoDB-only conversion. A production build and live runtime were not run. No PostgreSQL application connection remains. The approved geography dataset and migration of existing records are still pending. MongoDB replica-set transactions, RabbitMQ delivery, full runtime, and end-to-end EduCBE validation require configured local infrastructure and the authorized sandbox.

Protected registry endpoints deliberately fail closed until a verified principal is configured; the Phase 2 screens cannot read or change protected records without the identity provider and service configuration.

## External dependencies

- The user will supply the approved county, sub-county, ward, and boundary dataset later. No sample geography is seeded.
- The first local administrator must be bootstrapped and AUTH_ENCRYPTION_KEY configured before privileged government flows can run. Trusted principal validation and signed internal propagation are implemented in source but require configured services for runtime validation.
- Government data-sharing authority, school onboarding approval, controller/processor roles, and DPIA must be established before live data ingestion.
- Production domains, cloud region/data-localization evidence, KMS, object storage, and notification providers remain unconfigured.
- The user identified both EduCBE source checkouts: MongoDB/Mongoose in `Downloads/educbc` and PostgreSQL behind the Mongoose-compatible layer in `Documents/educbc`. Both contain a scheduled aggregate publisher. Dedicated client credentials, owner approval of the mapping, deployment scheduler configuration, and an authorized sandbox run are still needed; source event writes are not transactionally coupled to domain changes. Signed callbacks, target-to-source pulls, and financial reconciliation are not implemented.
- CI is configured for validation/build but no CD provider or deployment target has been selected; staging and production infrastructure are not provisioned.

## Next milestone

Next typecheck and build the MongoDB-only monolith, validate it with local MongoDB/Redis/RabbitMQ and a bootstrapped administrator, and package one API process. Then obtain approval for the EduCBE aggregate mapping and run the authorized sandbox flow. Implement the remaining source callbacks/pulls, finance reconciliation, OpenAPI docs, and data-backed government dashboards. Migrate existing records only after backups and an approved maintenance window.

File inventory: docs/PROJECT_FILE_MANIFEST.md.
