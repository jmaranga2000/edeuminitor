import "./load-env.js";
import { closeMongo, connectMongo, ensureMongoIndexes } from "../shared/database/index.js";
import { FeeStructureModel } from "../shared/database/index.js";

async function migrateMongoIngestionIndexes(): Promise<void> {
  if (process.env.CONFIRM_EDUMONITOR_MONGO_INGESTION_INDEX_MIGRATION !== "YES") {
    throw new Error("Set CONFIRM_EDUMONITOR_MONGO_INGESTION_INDEX_MIGRATION=YES after reviewing the migration plan.");
  }
  await connectMongo("edumonitor-mongo-ingestion-index-migration");
  try {
    const indexes = await FeeStructureModel.collection.indexes();
    const legacyIndex = indexes.find((index) => index.name === "schoolId_1_code_1" && index.unique === true);
    if (legacyIndex?.name) {
      await FeeStructureModel.collection.dropIndex(legacyIndex.name);
      console.info("Dropped the legacy fee-structure school/code unique index.");
    }
    await ensureMongoIndexes();
    console.info("MongoDB ingestion indexes are up to date.");
  } finally {
    await closeMongo();
  }
}

void migrateMongoIngestionIndexes().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown migration failure.";
  console.error("MongoDB ingestion index migration failed: " + message);
  process.exitCode = 1;
});
