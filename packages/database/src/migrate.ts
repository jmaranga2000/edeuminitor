import "../../../scripts/load-env.js";
import { closeMongo, connectMongo, ensureMongoIndexes } from "./index.js";

async function migrateMongo(): Promise<void> {
  await connectMongo("edumonitor-index-migration");
  try {
    await ensureMongoIndexes();
    console.info("EduMonitor MongoDB indexes are up to date.");
  } finally {
    await closeMongo();
  }
}

void migrateMongo().catch((error: unknown) => {
  console.error("MongoDB index migration failed: " + (error instanceof Error ? error.message : "Unknown error."));
  process.exitCode = 1;
});
