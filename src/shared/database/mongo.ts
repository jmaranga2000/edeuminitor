import mongoose, { type Connection } from "mongoose";

let connectionPromise: Promise<Connection> | undefined;

export async function connectMongo(applicationName: string): Promise<Connection> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI must be set before starting an application service.");
  if (!connectionPromise) {
    connectionPromise = mongoose.connect(uri, {
      appName: applicationName,
      maxPoolSize: Number(process.env.MONGODB_MAX_POOL_SIZE ?? 20),
      serverSelectionTimeoutMS: 10_000,
      autoIndex: process.env.NODE_ENV !== "production",
    }).then((client) => client.connection).catch((error: unknown) => {
      connectionPromise = undefined;
      throw error;
    });
  }
  return connectionPromise;
}

export async function closeMongo(): Promise<void> {
  if (!connectionPromise) return;
  await mongoose.disconnect();
  connectionPromise = undefined;
}

export async function withMongoTransaction<T>(
  work: (session: mongoose.ClientSession) => Promise<T>,
): Promise<T> {
  const connection = await connectMongo("edumonitor-transaction");
  const session = await connection.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export function serializeMongoValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(serializeMongoValue);
  if (value === null || typeof value !== "object" || value instanceof Date) return value;
  const record = value as Record<string, unknown>;
  const serialized: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(record)) {
    if (key === "_id") serialized.id = child;
    else serialized[key] = serializeMongoValue(child);
  }
  return serialized;
}

if (process.env.NODE_ENV === "production") {
  mongoose.set("autoIndex", false);
}
