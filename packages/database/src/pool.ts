import { Pool } from "pg";

export type DatabasePoolOptions = {
  applicationName: string;
  max?: number;
};

export function createDatabasePool(options: DatabasePoolOptions): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL must be set before starting a database-backed service.");
  }
  const ssl = process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: true } : undefined;
  return new Pool({
    connectionString,
    ...(ssl ? { ssl } : {}),
    max: options.max ?? 10,
    application_name: options.applicationName,
  });
}
