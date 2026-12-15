# Implementation Issues and External Dependencies

## Blocking dependencies

1. An official administrative geography source (counties, sub-counties, wards, stable codes, boundary geometries) must be identified and approved before seeding. No values are fabricated.
2. Docker is not installed or discoverable in the current environment, so Compose startup and live service/migration checks remain pending. pnpm 10 and the lockfile are available.
3. Government OIDC realm/client configuration, administrator MFA policy, approved roles, and geographical scopes need government identity-owner decisions.
4. Government data-sharing authority, school onboarding approval, controller/processor roles, and DPIA must be established before live data ingestion.
5. Production domains, cloud region/data-localization evidence, KMS, object storage, and notification providers remain unconfigured.
6. The EduCBE source code exists in multiple local folders and uses MongoDB/Mongoose, but the authoritative checkout and field mappings are unconfirmed. The push API contract is implemented but needs owner approval; source-side outbox/read APIs, dedicated credentials, callback registration, and a tested sandbox are still required.
7. Initial pilot roster and authorized school registry identifiers were not supplied.
8. No workload estimates or retention approval were supplied for selecting partition boundaries or automated data-retention actions.
9. ~~A pnpm lockfile must be generated and committed once pnpm is available; the CI install currently allows lockfile generation.~~ Resolved: pnpm 10 and the lockfile are now available.
10. A CD provider, deployment target, cloud region, and localization evidence have not been selected; only CI is implemented. Staging and production environments are not provisioned.

## Engineering constraints

- Do not run production migrations automatically from application replicas.
- Do not enable financial reporting until idempotency, source identity, confirmation, refunds/reversals, and reconciliation are validated.
- Do not report missing statistics as zero or populate dashboards with synthetic production-like figures.

## Remaining implementation backlog

These are code gaps in the current source tree, separate from the external approvals listed above:

1. EduCBE source-side OAuth client, source-specific mappers, outbox publisher, read API, scheduled pull, and callback consumer. This is blocked until the authoritative local checkout and field mappings are confirmed.
2. Reconciliation execution and review/resolution workflows across the independent source and monitoring records.
3. Precomputed analytics/reporting projections, async PDF/Excel/CSV generation, and private signed downloads.
4. Data-backed national/county/sub-county/school dashboards and interactive maps. The existing portal covers registry, geography browsing, and integration management only.
5. OpenAPI 3.1 endpoint documentation and generated API clients.
6. Remaining PostgreSQL-owned registry, geospatial, and event-inbox migration to MongoDB where the approved architecture still requires it. The registry currently remains PostgreSQL and the event inbox consumer writes to PostgreSQL.
7. Production-readiness work in Phase 8: live Docker/infrastructure validation, staging, load/security/restore tests, observability deployment, and approved cloud provisioning.

The EduMonitor-side MongoDB transactional outbox and RabbitMQ publisher for accepted push requests are implemented. Live MongoDB/RabbitMQ delivery has not been exercised in this environment, so this is source-complete rather than runtime-verified.

## Phase 2 runtime and identity dependencies

11. The geography importer requires an active, MFA-enrolled national user with the geography.manage permission; no import can run until identity records and the approved dataset exist.
12. Source typechecks and unit tests have run; live migrations, PostGIS import, Docker service startup, and browser validation remain pending because Docker is unavailable.
