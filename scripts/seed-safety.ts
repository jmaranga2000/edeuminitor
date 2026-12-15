import "./load-env.js";

export function assertDevelopmentSeedTarget(): void {
  if (process.env.SEED_LOGIN_ACCOUNTS?.trim().toLowerCase() !== "true") {
    throw new Error("Set SEED_LOGIN_ACCOUNTS=true to seed development login accounts. Use npm run db:seed:roles to seed only role definitions.");
  }
  if (process.env.NODE_ENV !== "development" && process.env.NODE_ENV !== "test") {
    throw new Error("Seeded login accounts are allowed only when NODE_ENV is development or test.");
  }

  const mongoUri = process.env.MONGODB_URI;
  if (!isLoopbackMongoUri(mongoUri) && process.env.ALLOW_REMOTE_LOGIN_SEED?.trim().toLowerCase() !== "true") {
    throw new Error("MONGODB_URI points to a remote database. Set ALLOW_REMOTE_LOGIN_SEED=true only for an isolated development/test database.");
  }
}

function isLoopbackMongoUri(uri: string | undefined): boolean {
  if (!uri) return false;
  try {
    const hostname = new URL(uri).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return false;
  }
}
