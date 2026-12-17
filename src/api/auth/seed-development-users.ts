import { assertDevelopmentSeedTarget } from "../../scripts/seed-safety.js";
import {
  AuditLogModel,
  closeMongo,
  connectMongo,
  ensureMongoIndexes,
  GovernmentRoleModel,
  GovernmentUserModel,
} from "../../shared/database/index.js";
import { generateTemporaryPassword, hashPassword } from "./password.js";

type SeedAccount = {
  emailVariable: string;
  defaultEmail: string;
  displayName: string;
  roleCode: string;
};

const seedAccounts: readonly SeedAccount[] = [
  {
    emailVariable: "SEED_NATIONAL_ADMIN_EMAIL",
    defaultEmail: "admin@edumonitor.local",
    displayName: "Local National Administrator",
    roleCode: "NATIONAL_ADMIN",
  },
  {
    emailVariable: "SEED_NATIONAL_OFFICER_EMAIL",
    defaultEmail: "officer@edumonitor.local",
    displayName: "Local National Education Officer",
    roleCode: "NATIONAL_EDUCATION_OFFICER",
  },
  {
    emailVariable: "SEED_FINANCE_OFFICER_EMAIL",
    defaultEmail: "finance@edumonitor.local",
    displayName: "Local Finance Officer",
    roleCode: "FINANCE_OFFICER",
  },
  {
    emailVariable: "SEED_DATA_ANALYST_EMAIL",
    defaultEmail: "analyst@edumonitor.local",
    displayName: "Local Data Analyst",
    roleCode: "DATA_ANALYST",
  },
  {
    emailVariable: "SEED_AUDITOR_EMAIL",
    defaultEmail: "auditor@edumonitor.local",
    displayName: "Local Auditor",
    roleCode: "AUDITOR",
  },
  {
    emailVariable: "SEED_INTEGRATION_ADMIN_EMAIL",
    defaultEmail: "integrations@edumonitor.local",
    displayName: "Local Integration Administrator",
    roleCode: "INTEGRATION_ADMIN",
  },
];

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error as { code?: unknown }).code === 11000;
}

function localAccountEmail(account: SeedAccount): string {
  const email = (process.env[account.emailVariable] ?? account.defaultEmail).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(account.emailVariable + " must be a valid email address.");
  }
  return email;
}



async function seedDevelopmentUsers(): Promise<void> {
  assertDevelopmentSeedTarget();

  const configuredAccounts = seedAccounts.map((account) => ({
    account,
    email: localAccountEmail(account),
  }));
  const accountEmails = configuredAccounts.map(({ email }) => email);
  if (new Set(accountEmails).size !== accountEmails.length) {
    throw new Error("Each seeded role must use a different email address. Check the SEED_*_EMAIL values.");
  }

  await connectMongo("edumonitor-development-user-seed");
  try {
    await ensureMongoIndexes();
    let createdCount = 0;
    let skippedCount = 0;

    console.info("Creating local-only invited accounts. Temporary passwords are displayed once; save them securely.");
    for (const { account, email } of configuredAccounts) {
      const existing = await GovernmentUserModel.exists({ email });
      if (existing) {
        skippedCount += 1;
        console.info("Skipped existing account (password and roles unchanged): " + email);
        continue;
      }

      const role = await GovernmentRoleModel.findOne({ _id: account.roleCode, isActive: true })
        .select("_id permissions").lean().exec();
      if (!role || !Array.isArray(role.permissions)) {
        throw new Error("The " + account.roleCode + " role is missing. Run npm run db:seed:roles first.");
      }

      const temporaryPassword = generateTemporaryPassword();
      const passwordHash = await hashPassword(temporaryPassword);
      let user;
      try {
        user = await GovernmentUserModel.create({
          email,
          passwordHash,
          mustChangePassword: true,
          displayName: account.displayName,
          status: "INVITED",
          roleCodes: [account.roleCode],
          permissions: role.permissions,
          geographyScopes: [{ level: "NATIONAL" }],
        });
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          skippedCount += 1;
          console.info("Skipped account created concurrently: " + email);
          continue;
        }
        throw error;
      }

      createdCount += 1;
      console.info("Email: " + email);
      console.info("Temporary password (shown once): " + temporaryPassword);
      console.info("Role: " + account.roleCode);

      await AuditLogModel.create({
        actorUserId: null,
        action: "users.seed_development_account",
        resourceType: "government_user",
        resourceId: user.id,
        outcome: "SUCCESS",
        sourceIp: null,
        userAgent: "development account seed command",
        details: { roles: [account.roleCode], seedEnvironment: process.env.NODE_ENV },
      });
    }

    console.info("Development account seed complete. Created: " + createdCount + "; skipped: " + skippedCount + ".");
    console.info("All seeded users must change their temporary password at first sign-in.");
    console.info("National and integration administrators must also enroll an authenticator.");
  } finally {
    await closeMongo();
  }
}

void seedDevelopmentUsers().catch((error: unknown) => {
  console.error("Development account seed failed: " + (error instanceof Error ? error.message : "Unknown error."));
  process.exitCode = 1;
});
