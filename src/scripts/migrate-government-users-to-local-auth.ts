import "./load-env.js";
import { closeMongo, connectMongo, ensureMongoIndexes, GovernmentUserModel } from "../shared/database/index.js";

async function migrate(): Promise<void> {
  await connectMongo("edumonitor-local-auth-migration");
  try {
    await ensureMongoIndexes();
    const result = await GovernmentUserModel.collection.updateMany(
      { $or: [{ oidcIssuer: { $exists: true } }, { oidcSubject: { $exists: true } }] },
      {
        $unset: { oidcIssuer: "", oidcSubject: "" },
        $set: {
          passwordHash: null,
          mustChangePassword: true,
          passwordChangedAt: null,
          mfaSecretCiphertext: null,
          mfaEnrolledAt: null,
        },
        $inc: { authSessionVersion: 1 },
      },
    );
    console.info("Prepared " + result.modifiedCount + " existing accounts for local password sign-in.");
    console.info("Provision a new bootstrap administrator, then issue fresh temporary passwords to existing users.");
  } finally {
    await closeMongo();
  }
}

void migrate().catch((error: unknown) => {
  console.error("Government-user auth migration failed: " + (error instanceof Error ? error.message : "Unknown error."));
  process.exitCode = 1;
});
