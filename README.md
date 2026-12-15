# EduMonitor Kenya

EduMonitor is a national education monitoring and reporting platform, separate from EduCBE. EduCBE remains a school-management source; EduMonitor receives approved data through its APIs and events, never through direct database access.

## Current milestone

Phase 5 adds scoped machine-client ingestion for aggregate attendance, enrollment, staff, fee structures, transactions, and finance summaries. Accepted writes, idempotency receipts, sync logs, integration health, and RabbitMQ outbox events commit together in MongoDB; the worker publishes MongoDB and legacy PostgreSQL outboxes with confirms and retry/dead-letter handling. The root `app/` portal currently covers school registry, geography, and integration management; national/regional monitoring dashboards, the EduCBE source-side adapter and pull sync, and reconciliation execution remain unfinished. No school/geography sample data or successful external integration is fabricated.

## Requirements

- Node.js 20.19 or later
- pnpm 10
- Docker Desktop with Docker Compose

## Local setup

1. Copy .env.example to .env and replace the local development passwords. These credentials are for local development only.
2. Install dependencies with pnpm install.
3. Start PostgreSQL/PostGIS, Redis, RabbitMQ, and Keycloak with pnpm infra:up.
4. Apply versioned SQL migrations once with pnpm db:migrate. Application replicas do not run migrations automatically.
5. Seed system roles and permissions with pnpm db:seed. This command is safe to rerun.
6. Start available apps with pnpm dev.

CI checks the frozen pnpm lockfile, workspace types, application builds, unit tests, migrations, and permission seeding. Compose is for local development; CD and staging/production provisioning require an approved hosting target, cloud region, and data-localization plan.

To import approved boundaries, prepare a complete EPSG:4326 GeoJSON snapshot and its signed-off dataset-manifest.json, then run:
pnpm --filter @edumonitor/geospatial-service import-geography -- <approved-dataset-directory>

The importer requires an active MFA-enrolled national user with geography.manage permission and records the source, checksum, actor, and audit event. Do not put credentials or source data in the repository.

See docs/architecture/ARCHITECTURE.md, docs/IMPLEMENTATION_PROGRESS.md, and docs/IMPLEMENTATION_ISSUES.md.
