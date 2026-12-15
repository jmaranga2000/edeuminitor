# EduCBE adapter boundary

EduMonitor exposes the versioned machine-client push API in `docs/integration/INGESTION_CONTRACT_V1.md` for aggregate attendance, enrollment, staff, staff attendance, fee structures, transactions, and finance summaries. Source publishers now live in both authorized EduCBE checkouts: `Downloads/educbc` (MongoDB/Mongoose) and `Documents/educbc` (PostgreSQL through the Mongoose-compatible adapter). Each checkout maps its own records and stores its outbox in its own database. EduMonitor does not connect directly to either school database.

The source publisher uses OAuth client credentials, an authenticated scheduled route, an idempotent durable snapshot outbox, bounded retries, and a dead-letter state. It sends aggregates, suppresses small enrollment/staff cells, and hashes student references. Its source reads and outbox inserts are not one transaction with the original school-domain write; scheduled snapshots provide eventual synchronization and retry after a failed run.

The mapping is implemented but still needs owner approval and a configured school integration. No successful external integration is claimed until both source database variants are exercised against the EduMonitor API and the scheduled route. Signed callbacks, EduMonitor-to-source pull synchronization, and finance reconciliation remain separate future work.
