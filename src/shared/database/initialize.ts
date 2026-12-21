import { connectMongo } from "./mongo";
import { ensureMongoIndexes } from "./mongo-indexes";

let indexesPromise: Promise<void> | undefined;

export async function initializeMongo(applicationName: string): Promise<void> {
  await connectMongo(applicationName);
  if (!indexesPromise) {
    indexesPromise = ensureMongoIndexes().catch((error: unknown) => {
      indexesPromise = undefined;
      throw error;
    });
  }
  await indexesPromise;
}
