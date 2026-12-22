import assert from "node:assert/strict";
import test from "node:test";
import { IntegrationDashboardSchema, IntegrationSchoolSearchQuerySchema } from "./integration";

const dashboardItem = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  schoolId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  schoolName: "Example School",
  schoolStatus: "ACTIVE",
  schoolApprovalStatus: "APPROVED",
  systemCode: "SCHOOL_SYSTEM",
  status: "ACTIVE",
  scopes: ["attendance.write"],
  lastAuthenticatedAt: null,
  lastHealthCheckedAt: null,
  healthStatus: "UNKNOWN",
  healthErrorSummary: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  lastSyncStatus: null,
  lastSyncAt: null,
  lastSyncAccepted: null,
  lastSyncRejected: null,
  webhookEndpoints: [{
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    endpointUrl: "https://school.example.org/callback",
    status: "ACTIVE",
    subscribedEvents: ["attendance.submitted"],
    verifiedAt: "2026-01-01T00:00:00.000Z",
  }],
};

test("integration dashboard shape includes callback status but rejects credential fields", () => {
  assert.equal(IntegrationDashboardSchema.safeParse([dashboardItem]).success, true);
  assert.equal(IntegrationDashboardSchema.safeParse([{ ...dashboardItem, clientSecret: "must-not-be-listed" }]).success, false);
});

test("integration school search requires a meaningful query", () => {
  assert.equal(IntegrationSchoolSearchQuerySchema.safeParse({ search: "Kisumu" }).success, true);
  assert.equal(IntegrationSchoolSearchQuerySchema.safeParse({ search: " " }).success, false);
});
