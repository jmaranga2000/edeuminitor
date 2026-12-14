# Database package

EduMonitor application data uses MongoDB through Mongoose. Set `MONGODB_URI`; local transactions require the configured MongoDB replica set. The shared connection is created once per process, and multi-document writes should use `withMongoTransaction`.

The package exports Mongoose models designed around read paths: bounded snapshot details (grade and staff category breakdowns) are embedded; high-volume attendance and financial ledger records are separate documents. Monitoring documents carry an extended school/geography reference so scoped dashboards do not need cross-collection lookups. Index creation is explicit and non-destructive through `ensureMongoIndexes`; production startup fails visibly if required indexes cannot be created.

PostgreSQL is retained only as Keycloak's required persistence store. `packages/database/src/migrate.ts` and the numbered SQL files are legacy application-schema tooling and must not be used for EduMonitor application data. `pnpm db:seed` seeds the MongoDB government roles and permissions. The application service migration from the remaining SQL repositories is in progress; do not deploy a mixed PostgreSQL/MongoDB application configuration.

MongoDB transactions need a replica set, including in local development. The Compose MongoDB health check initializes the single-node `rs0` replica set.
