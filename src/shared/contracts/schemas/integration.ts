import { z } from "zod";
import { SchoolApprovalStatusSchema, SchoolOperationalStatusSchema } from "./school";

export const IntegrationScopeSchema = z.enum([
  "school.profile.write",
  "attendance.write",
  "enrollment.write",
  "staff.write",
  "finance.write",
  "finance.transactions.write",
]);

export const CreateIntegrationSchema = z.object({
  schoolId: z.string().uuid(),
  systemCode: z.string().trim().min(2).max(40).regex(/^[A-Z][A-Z0-9_]*$/),
  scopes: z.array(IntegrationScopeSchema).min(1).max(6).refine((values) => new Set(values).size === values.length, "Scopes must be unique."),
}).strict();

export const CreateWebhookSchema = z.object({
  endpointUrl: z.string().url().max(2048),
  subscribedEvents: z.array(z.string().regex(/^[a-z][a-z0-9_.]{1,99}$/)).max(50).refine((values) => new Set(values).size === values.length, "Events must be unique."),
}).strict();

export const IntegrationIdSchema = z.string().uuid();

export const IntegrationStatusSchema = z.enum(["PENDING_APPROVAL", "ACTIVE", "SUSPENDED", "REVOKED"]);
export const IntegrationHealthStatusSchema = z.enum(["UNKNOWN", "HEALTHY", "DEGRADED", "UNHEALTHY"]);
export const IntegrationSyncStatusSchema = z.enum(["RUNNING", "SUCCEEDED", "PARTIAL", "FAILED", "CANCELLED"]);
export const WebhookStatusSchema = z.enum(["PENDING_VERIFICATION", "ACTIVE", "PAUSED", "REVOKED"]);

export const IntegrationWebhookSummarySchema = z.object({
  id: z.string().uuid(),
  endpointUrl: z.string().url(),
  status: WebhookStatusSchema,
  subscribedEvents: z.array(z.string()),
  verifiedAt: z.string().datetime({ offset: true }).nullable(),
}).strict();

export const IntegrationDashboardItemSchema = z.object({
  id: z.string().uuid(),
  schoolId: z.string().uuid(),
  schoolName: z.string(),
  schoolStatus: SchoolOperationalStatusSchema,
  schoolApprovalStatus: SchoolApprovalStatusSchema,
  systemCode: z.string(),
  status: IntegrationStatusSchema,
  scopes: z.array(IntegrationScopeSchema),
  lastAuthenticatedAt: z.string().datetime({ offset: true }).nullable(),
  lastHealthCheckedAt: z.string().datetime({ offset: true }).nullable(),
  healthStatus: IntegrationHealthStatusSchema,
  healthErrorSummary: z.string().nullable(),
  createdAt: z.string().datetime({ offset: true }),
  lastSyncStatus: IntegrationSyncStatusSchema.nullable(),
  lastSyncAt: z.string().datetime({ offset: true }).nullable(),
  lastSyncAccepted: z.number().int().nonnegative().nullable(),
  lastSyncRejected: z.number().int().nonnegative().nullable(),
  webhookEndpoints: z.array(IntegrationWebhookSummarySchema),
}).strict();

export const IntegrationDashboardSchema = z.array(IntegrationDashboardItemSchema);

export const IntegrationSchoolSearchQuerySchema = z.object({
  search: z.string().trim().min(2).max(160),
}).strict();

export const IntegrationSchoolOptionSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  officialCode: z.string().nullable(),
  countyName: z.string().nullable(),
}).strict();

export const IntegrationSchoolSearchResultsSchema = z.array(IntegrationSchoolOptionSchema);

export type CreateIntegrationInput = z.infer<typeof CreateIntegrationSchema>;
export type CreateWebhookInput = z.infer<typeof CreateWebhookSchema>;
export type IntegrationDashboardItem = z.infer<typeof IntegrationDashboardItemSchema>;
export type IntegrationSchoolOption = z.infer<typeof IntegrationSchoolOptionSchema>;

