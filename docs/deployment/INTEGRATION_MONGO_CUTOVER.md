# Integration storage cutover

> **Legacy procedure:** This document describes the former PostgreSQL/Redis/RabbitMQ integration deployment and is not part of the current Next.js/MongoDB runtime setup. Do not follow its cutover steps for a new deployment. Review and retire this migration procedure separately before executing any database migration.

The integration administration service stores OAuth clients, callback state, sync health, credential-rotation history, and its audit events in MongoDB. The school registry remains owned by PostgreSQL, and the integration service reads current school approval and geographic scope from that registry. Before cutover, copy existing integration-owned data to MongoDB.

## Preconditions

- Stop the integration service and any provisioning/token/webhook writers for the duration of the copy.
- Back up PostgreSQL and MongoDB and verify that both backups can be restored.
- Apply PostgreSQL migrations through `0019_eventing_delivery_reliability.sql`.
- Configure `DATABASE_URL` for the existing registry/integration tables and `MONGODB_URI` for the MongoDB replica set.
- Configure Redis for the gateway machine-client rate limiter. The event-ingestion worker needs `DATABASE_URL`, `MONGODB_URI`, and `RABBITMQ_URL` because it consumes into the PostgreSQL event inbox while publishing both PostgreSQL and MongoDB outboxes.
- Keep the KMS/encryption key material that decrypts existing callback secrets available. The migration never exports or decrypts credentials.

## Run the copy

After reviewing the data and maintenance window, run:

```powershell
$env:CONFIRM_EDUMONITOR_INTEGRATION_MIGRATION = "YES"
npm run db:migrate-integration-data
```

The copy is idempotent and inserts missing Mongo records without overwriting records already changed after a prior run. It migrates client verifiers, approval state and scopes, encrypted callback secrets, credential-rotation history, sync logs, data-quality issues, delivery attempts, and append-only audit records. Webhooks without stored ciphertext are imported paused with a rotation-required marker; they are not activated.

Review the printed counts against PostgreSQL counts and check a sample of integration IDs/statuses, callback key IDs, sync history, and audit timestamps before starting the new service. MongoDB must be running as a writable replica set for transactional ingestion.

## Ingestion index update

Fee structures now permit versioned records by effective date. The index migration replaces the legacy unique `(schoolId, code)` index with `(schoolId, code, effectiveFrom)` and creates the new ingestion and outbox indexes. It does not alter document data. After backing up MongoDB, run:

```powershell
$env:CONFIRM_EDUMONITOR_MONGO_INGESTION_INDEX_MIGRATION = "YES"
npm run db:migrate-mongo-ingestion-indexes
```

Neither migration runs during application startup. Do not route traffic to the new integration service until the copy and index migration are reviewed. Keep PostgreSQL backups until the rollback window is closed. New writes after cutover live in MongoDB and must be reconciled before rollback to the old writer.
