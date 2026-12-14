# Implementation Issues and External Dependencies

## Blocking dependencies

1. An official administrative geography source (counties, sub-counties, wards, stable codes, boundary geometries) must be identified and approved before seeding. No values are fabricated.
2. Docker is not installed or discoverable in the current environment, so Compose startup and live service/migration checks remain pending. pnpm 10 and the lockfile are available.
3. Government OIDC realm/client configuration, administrator MFA policy, approved roles, and geographical scopes need government identity-owner decisions.
4. Government data-sharing authority, school onboarding approval, controller/processor roles, and DPIA must be established before live data ingestion.
5. Production domains, cloud region/data-localization evidence, KMS, object storage, and notification providers remain unconfigured.
6. EduCBE adapter needs an approved service contract, integration credentials, callback registration, and tested sandbox endpoint.
7. Initial pilot roster and authorized school registry identifiers were not supplied.
8. No workload estimates or retention approval were supplied for selecting partition boundaries or automated data-retention actions.
9. ~~A pnpm lockfile must be generated and committed once pnpm is available; the CI install currently allows lockfile generation.~~ Resolved: pnpm 10 and the lockfile are now available.
10. A CD provider, deployment target, cloud region, and localization evidence have not been selected; only CI is implemented. Staging and production environments are not provisioned.

## Engineering constraints

- Do not run production migrations automatically from application replicas.
- Do not enable financial reporting until idempotency, source identity, confirmation, refunds/reversals, and reconciliation are validated.
- Do not report missing statistics as zero or populate dashboards with synthetic production-like figures.

## Phase 2 runtime and identity dependencies

11. The geography importer requires an active, MFA-enrolled national user with the geography.manage permission; no import can run until identity records and the approved dataset exist.
12. Source typechecks and unit tests have run; live migrations, PostGIS import, Docker service startup, and browser validation remain pending because Docker is unavailable.
