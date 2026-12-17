import "../../scripts/load-env.js";
import { closeMongo, connectMongo, ensureMongoIndexes, AuditLogModel, GovernmentRoleModel, GovernmentUserModel } from "../../shared/database/index.js";
import { generateTemporaryPassword, hashPassword } from "./password.js";

async function bootstrap(): Promise<void> {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const displayName = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !displayName) {
    throw new Error("Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_NAME before running this one-time command.");
  }
  await connectMongo("edumonitor-admin-bootstrap");
  try {
    await ensureMongoIndexes();
    const existing = await GovernmentUserModel.exists({
      roleCodes: "NATIONAL_ADMIN",
      passwordHash: { $type: "string" },
    });
    if (existing) throw new Error("A local national administrator account already exists.");
    if (await GovernmentUserModel.exists({ email })) throw new Error("This email already belongs to a government user.");

    const role = await GovernmentRoleModel.findOne({ _id: "NATIONAL_ADMIN", isActive: true })
      .select("_id permissions").lean().exec();
    if (!role) throw new Error("The NATIONAL_ADMIN role is missing. Run npm run db:seed first.");
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    const [user] = await GovernmentUserModel.create([{
      email,
      passwordHash,
      mustChangePassword: true,
      displayName,
      status: "INVITED",
      roleCodes: ["NATIONAL_ADMIN"],
      permissions: role.permissions,
      geographyScopes: [{ level: "NATIONAL" }],
    }]);
    if (!user) throw new Error("Administrator bootstrap returned no account.");
    await AuditLogModel.create({
      actorUserId: null,
      action: "users.bootstrap_national_admin",
      resourceType: "government_user",
      resourceId: user.id,
      outcome: "SUCCESS",
      sourceIp: null,
      userAgent: "operator bootstrap command",
      details: { roles: ["NATIONAL_ADMIN"] },
    });
    console.info("Created the initial national administrator.");
    console.info("Email: " + email);
    console.info("Temporary password (shown once): " + temporaryPassword);
    console.info("The user must change this password and enroll an authenticator at first sign-in.");
  } finally {
    await closeMongo();
  }
}

void bootstrap().catch((error: unknown) => {
  console.error("Administrator bootstrap failed: " + (error instanceof Error ? error.message : "Unknown error."));
  process.exitCode = 1;
});
