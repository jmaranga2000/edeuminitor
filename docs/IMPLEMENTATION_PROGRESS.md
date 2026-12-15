# Implementation Progress

Updated: 2026-12-15

## Phase 1 — Project foundation

- [x] Create the Desktop monorepo layout and architecture documentation.
- [x] Configure pnpm workspaces, Turborepo, and strict TypeScript settings.
- [x] Create the Next.js government portal shell without fabricated dashboards.
- [x] Create the NestJS API gateway and service health endpoints.
- [x] Configure local PostgreSQL/PostGIS, Redis, RabbitMQ, and Keycloak services.
- [x] Create the initial service-owned schema migrations, RBAC tables, geographic scopes, and append-only audit storage.
- [x] Add the native pg migration runner with checksums, ledger, transactions, and advisory locking.
- [x] Add idempotent system permission seeding and CI configuration.
- [x] Restore workspace dependencies and generate the pnpm lockfile.
- [x] Repair the migration runner, OIDC source, security guards, portal level selection, and Windows test scripts found by source validation.
- [x] Add local PostgreSQL/PostGIS initialization for Keycloak and health checks for Redis and RabbitMQ.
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
- [x] Connect protected API routes to trusted OIDC principals and signed service-to-service identity propagation.
- [ ] Configure the real Keycloak realm/client and validate protected registry flows at runtime.
- [ ] Run live migrations, PostGIS import, and portal/service smoke checks against local infrastructure.

## Phase 3 — Identity and integration management

- [x] Configure local Keycloak deployment with an imported government realm, PKCE authorization-code client, disabled self-registration/password grant, and required TOTP setup.
- [x] Implement government OIDC sessions, MFA gates for administrative roles, Redis session state, CSRF protection, and signed internal principal context.
- [x] Implement government roles, permissions, geographic scope enforcement, scoped user provisioning, and access updates.
- [x] Implement school-specific OAuth client credentials, 15-minute signed tokens, credential rotation/revocation, scope enforcement, and callback signing/verification.
- [x] Build the integration dashboard for scoped school search, client provisioning/approval, credential rotation/revocation, callback management, and health visibility.
- [ ] Deploy Keycloak to the approved hosting environment; register production OIDC redirect/web origins and approved school callback URLs.
- [ ] Configure production identity secrets/MFA assurance and validate the government and school-client flows against the deployed provider.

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
- [ ] Migrate registry, geospatial, and remaining event-processing application repositories from PostgreSQL to MongoDB before deployment.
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

Shared contract tests pass (12 tests); the database outbox contract tests pass (2 tests); the event worker tests pass (2 tests). Focused TypeScript checks pass for the ingestion services, shared database/auth/contracts, API gateway, integration service, and event worker. MongoDB replica-set transaction tests, RabbitMQ delivery tests, all-service integration tests, webhooks, and end-to-end EduCBE validation remain unverified until the authorized runtime and source adapter are available. The SQL-backed registry/geospatial services and PostgreSQL migrations remain in place; no production migration or data cutover has been run.

Protected registry endpoints deliberately fail closed until a verified principal is configured; the Phase 2 screens cannot read or change protected records without the identity provider and service configuration.

## External dependencies

- The user will supply the approved county, sub-county, ward, and boundary dataset later. No sample geography is seeded.
- Government OIDC realm/client configuration, administrator MFA policy, and role/scope assignments remain environment inputs. Trusted principal validation and signed internal propagation are implemented in source but require configured services for runtime validation.
- Government data-sharing authority, school onboarding approval, controller/processor roles, and DPIA must be established before live data ingestion.
- Production domains, cloud region/data-localization evidence, KMS, object storage, and notification providers remain unconfigured.
- The user identified both EduCBE source checkouts: MongoDB/Mongoose in `Downloads/educbc` and PostgreSQL behind the Mongoose-compatible layer in `Documents/educbc`. Both contain a scheduled aggregate publisher. Dedicated client credentials, owner approval of the mapping, deployment scheduler configuration, and an authorized sandbox run are still needed; source event writes are not transactionally coupled to domain changes. Signed callbacks, target-to-source pulls, and financial reconciliation are not implemented.
- CI is configured for validation/build but no CD provider or deployment target has been selected; staging and production infrastructure are not provisioned.

## Next milestone

Next obtain approval for the implemented EduCBE aggregate mapping, configure credentials and the scheduler in both database variants, and run the authorized sandbox flow. Then implement transactional source events or CDC, source pull/callback paths, finance reconciliation, OpenAPI docs, and data-backed government dashboards. Run Mongo migrations only after backups and an approved maintenance window; complete the remaining registry/geospatial/event-service database migration before deployment.

File inventory: docs/PROJECT_FILE_MANIFEST.md.
