# Implementation Issues and External Dependencies

## Blocking dependencies

1. Kenya's 47 counties, 290 IEBC constituencies, and 1,450 IEBC wards are prepared from the documented source bundle at `database/reference-data/kenya`. Two official ward polygons (Sala and Terik) are missing from the available boundary source; they remain selectable with null geometry and cannot pass school GPS approval until reviewed boundaries are supplied. National data-steward approval is still required for a production import.
2. Docker is not installed or discoverable in the current environment, so Compose startup and live service/migration checks remain pending. npm 11 and package-lock.json are available.
3. Production local-auth encryption-key custody, initial administrator bootstrap, approved roles, and geographical scopes need government owner decisions.
4. Government data-sharing authority, school onboarding approval, controller/processor roles, and DPIA must be established before live data ingestion.
5. Production domains, cloud region/data-localization evidence, KMS, object storage, and notification providers remain unconfigured.
6. The EduCBE source code exists in multiple local folders and uses MongoDB/Mongoose, but the authoritative checkout and field mappings are unconfirmed. The push API contract is implemented but needs owner approval; source-side outbox/read APIs, dedicated credentials, callback registration, and a tested sandbox are still required.
7. Initial pilot roster and authorized school registry identifiers were not supplied.
8. No workload estimates or retention approval were supplied for selecting partition boundaries or automated data-retention actions.
9. Resolved: dependencies and scripts are consolidated into the root npm package with a root package-lock.json.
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
6. Review existing records and legacy migration artifacts before the MongoDB-only production cutover. The current application runtime no longer uses PostgreSQL.
7. Production-readiness work in Phase 8: live Docker/infrastructure validation, staging, load/security/restore tests, observability deployment, and approved cloud provisioning.

The Next.js migration replaces the former RabbitMQ publisher with Vercel Queues and a scheduled MongoDB outbox recovery handler. Live MongoDB/Vercel Queue delivery has not been exercised in this environment, so this is source-complete rather than runtime-verified.

## Phase 2 runtime and identity dependencies

11. The geography importer requires an active, MFA-enrolled national user with the geography.manage permission. The snapshot is prepared, but the remote database import remains pending the authorized import actor UUID.
12. Source typechecks and unit tests have run; live migrations, PostGIS import, Docker service startup, and browser validation remain pending because Docker is unavailable.
