import "dotenv/config";
import { closeMongo, connectMongo } from "./mongo.js";
import { GovernmentRoleModel } from "./models.js";

const roles: Array<{ code: string; name: string; description: string; permissions: string[] }> = [
  {
    code: "NATIONAL_ADMIN",
    name: "National administrator",
    description: "National education system administration.",
    permissions: [
      "schools.read", "schools.manage", "schools.verify", "schools.approve", "geography.read", "geography.manage",
      "attendance.read", "attendance.correct", "enrollment.read", "staff.read", "finance.summary.read",
      "finance.transactions.read", "finance.reconciliation.read", "reports.read", "reports.export", "reports.manage",
      "integrations.read", "integrations.manage", "audit.read", "users.manage",
    ],
  },
  {
    code: "NATIONAL_EDUCATION_OFFICER",
    name: "National education officer",
    description: "National read and reporting access.",
    permissions: ["schools.read", "geography.read", "attendance.read", "enrollment.read", "staff.read", "reports.read", "reports.export"],
  },
  {
    code: "COUNTY_EDUCATION_OFFICER",
    name: "County education officer",
    description: "Education access scoped to assigned counties.",
    permissions: ["schools.read", "schools.manage", "geography.read", "attendance.read", "enrollment.read", "staff.read", "reports.read", "reports.export"],
  },
  {
    code: "SUB_COUNTY_EDUCATION_OFFICER",
    name: "Sub-county education officer",
    description: "Education access scoped to assigned sub-counties.",
    permissions: ["schools.read", "schools.manage", "geography.read", "attendance.read", "enrollment.read", "staff.read", "reports.read", "reports.export"],
  },
  {
    code: "SCHOOL_INSPECTOR",
    name: "School inspector",
    description: "Read and inspection access scoped to assigned areas.",
    permissions: ["schools.read", "geography.read", "attendance.read", "enrollment.read", "staff.read", "reports.read"],
  },
  {
    code: "FINANCE_OFFICER",
    name: "Finance officer",
    description: "Read-only finance and reconciliation access.",
    permissions: ["schools.read", "finance.summary.read", "finance.transactions.read", "finance.reconciliation.read", "reports.read", "reports.export"],
  },
  {
    code: "DATA_ANALYST",
    name: "Data analyst",
    description: "Aggregate analytics and report export access.",
    permissions: ["schools.read", "geography.read", "attendance.read", "enrollment.read", "staff.read", "finance.summary.read", "reports.read", "reports.export"],
  },
  {
    code: "INTEGRATION_ADMIN",
    name: "Integration administrator",
    description: "Manage approved school integrations and webhooks.",
    permissions: ["integrations.read", "integrations.manage", "audit.read"],
  },
  {
    code: "AUDITOR",
    name: "Auditor",
    description: "Read-only audit and reporting access.",
    permissions: ["schools.read", "attendance.read", "enrollment.read", "staff.read", "finance.summary.read", "finance.reconciliation.read", "reports.read", "audit.read"],
  },
  {
    code: "PLATFORM_ADMIN",
    name: "Platform administrator",
    description: "Platform configuration access; separate from education data privileges.",
    permissions: ["platform.configuration.manage", "audit.read"],
  },
];

async function seedSystemPermissions(): Promise<void> {
  await connectMongo("edumonitor-permissions-seed");
  try {
    for (const role of roles) {
      await GovernmentRoleModel.updateOne(
        { _id: role.code },
        { $set: { name: role.name, description: role.description, permissions: role.permissions, isActive: true } },
        { upsert: true },
      ).exec();
    }
    console.info("System roles and permissions are up to date.");
  } finally {
    await closeMongo();
  }
}

void seedSystemPermissions().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown seed failure.";
  console.error("Database seed failed: " + message);
  process.exitCode = 1;
});
