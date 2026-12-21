import { z } from "zod";
import { SchoolApprovalStatusSchema, SchoolInstructionModeSchema, SchoolOperationalStatusSchema, SchoolOwnershipSchema } from "./school";

export const SchoolRegistryRecordSchema = z.object({
  id: z.string().uuid(),
  officialCode: z.string().nullable(),
  name: z.string(),
  ownership: SchoolOwnershipSchema,
  level: z.string(),
  levels: z.array(z.string()),
  operationalStatus: SchoolOperationalStatusSchema,
  approvalStatus: SchoolApprovalStatusSchema,
  lastReviewAction: z.enum(["SUBMITTED", "APPROVED", "REJECTED", "RETURNED_FOR_CHANGES"]).nullable(),
  lastReviewReason: z.string().nullable(),
  lastReviewedAt: z.string().datetime({ offset: true }).nullable(),
  categoryId: z.string().uuid().nullable(),
  countyId: z.string().uuid().nullable(),
  subCountyId: z.string().uuid().nullable(),
  wardId: z.string().uuid().nullable(),
  countyName: z.string().nullable(),
  subCountyName: z.string().nullable(),
  wardName: z.string().nullable(),
  physicalAddress: z.string().nullable(),
  locality: z.string().nullable(),
  instructionMode: SchoolInstructionModeSchema,
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  registeredAt: z.string().datetime({ offset: true }),
  lastSuccessfulSyncAt: z.string().datetime({ offset: true }).nullable(),
  integrationStatus: z.enum(["NOT_CONNECTED", "PENDING_APPROVAL", "ACTIVE", "SUSPENDED", "REVOKED", "UNKNOWN"]),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
}).strict();

export const SchoolRegistryPageSchema = z.object({
  items: z.array(SchoolRegistryRecordSchema),
  nextCursor: z.string().nullable(),
  limit: z.number().int().min(1).max(100),
}).strict();

export const GeographyAreaSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  geometry: z.unknown().nullable(),
}).passthrough();

export const GeographyAreaListSchema = z.array(GeographyAreaSchema);

export type SchoolRegistryRecord = z.infer<typeof SchoolRegistryRecordSchema>;
export type SchoolRegistryPage = z.infer<typeof SchoolRegistryPageSchema>;
export type GeographyArea = z.infer<typeof GeographyAreaSchema>;
