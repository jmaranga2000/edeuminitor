import { z } from "zod";

export const SchoolOwnershipSchema = z.enum(["PUBLIC", "PRIVATE", "COMMUNITY", "FAITH_BASED", "OTHER"]);
export const SchoolLevelSchema = z.enum([
  "EARLY_CHILDHOOD",
  "PRIMARY",
  "JUNIOR_SECONDARY",
  "SENIOR_SECONDARY",
  "TVET",
  "OTHER",
]);
export const SchoolInstructionModeSchema = z.enum(["DAY", "BOARDING", "MIXED", "NOT_RECORDED"]);
export const SchoolOperationalStatusSchema = z.enum([
  "PENDING_VERIFICATION",
  "ACTIVE",
  "SUSPENDED",
  "CLOSED",
  "ARCHIVED",
]);
export const SchoolApprovalStatusSchema = z.enum(["DRAFT", "PENDING_REVIEW", "APPROVED", "REJECTED"]);

const IdentifierSchema = z.object({
  issuer: z.string().trim().min(1).max(100),
  identifierType: z.string().trim().min(1).max(60),
  identifierValue: z.string().trim().min(1).max(120),
}).strict();

export const CreateSchoolSchema = z.object({
  eduCbeApiKey: z.string().trim().max(128).regex(/^edm1\.edm_[A-Za-z0-9_-]{24}\.[A-Za-z0-9_-]{43}$/).optional(),
  officialCode: z.string().trim().min(1).max(40).optional(),
  name: z.string().trim().min(2).max(240),
  ownership: SchoolOwnershipSchema,
  levels: z.array(SchoolLevelSchema).min(1).max(6).refine((values) => new Set(values).size === values.length).optional(),
  instructionMode: SchoolInstructionModeSchema.optional(),
  categoryId: z.string().uuid().optional(),
  countyId: z.string().uuid().optional(),
  subCountyId: z.string().uuid().optional(),
  wardId: z.string().uuid().optional(),
  physicalAddress: z.string().trim().min(5).max(1000).optional(),
  locality: z.string().trim().max(160).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  identifiers: z.array(IdentifierSchema).max(20).default([]),
}).strict().superRefine((value, context) => {
  const hasGeography = [value.countyId, value.subCountyId, value.wardId].filter(Boolean).length;
  if (hasGeography !== 0 && hasGeography !== 3) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["countyId"], message: "Choose the county, constituency, and ward together." });
  }
  if (!value.eduCbeApiKey) {
    if (!value.levels?.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["levels"], message: "Choose at least one school level." });
    if (!value.instructionMode) context.addIssue({ code: z.ZodIssueCode.custom, path: ["instructionMode"], message: "Choose an operating mode." });
    if (!value.physicalAddress) context.addIssue({ code: z.ZodIssueCode.custom, path: ["physicalAddress"], message: "Enter a physical address." });
    if (hasGeography !== 3) context.addIssue({ code: z.ZodIssueCode.custom, path: ["countyId"], message: "Choose an active county, constituency, and ward." });
  }
  if ((value.latitude === undefined) !== (value.longitude === undefined)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["latitude"],
      message: "Latitude and longitude must be supplied together.",
    });
  }
});

export const UpdateSchoolSchema = z.object({
  eduCbeApiKey: z.string().trim().max(128).regex(/^edm1\.edm_[A-Za-z0-9_-]{24}\.[A-Za-z0-9_-]{43}$/).optional(),
  officialCode: z.string().trim().min(1).max(40).nullable().optional(),
  name: z.string().trim().min(2).max(240).optional(),
  ownership: SchoolOwnershipSchema.optional(),
  levels: z.array(SchoolLevelSchema).min(1).max(6).refine((values) => new Set(values).size === values.length).optional(),
  instructionMode: SchoolInstructionModeSchema.optional(),
  categoryId: z.string().uuid().nullable().optional(),
  countyId: z.string().uuid().optional(),
  subCountyId: z.string().uuid().optional(),
  wardId: z.string().uuid().optional(),
  physicalAddress: z.string().trim().min(5).max(1000).optional(),
  locality: z.string().trim().max(160).nullable().optional(),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  identifiers: z.array(IdentifierSchema).max(20).optional(),
}).strict().superRefine((value, context) => {
  const hasGeography = [value.countyId, value.subCountyId, value.wardId].filter((item) => item !== undefined).length;
  if (hasGeography !== 0 && hasGeography !== 3) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["countyId"], message: "Choose the county, constituency, and ward together." });
  }
  if (Object.keys(value).length === 0) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "At least one field must be changed." });
  }
  if ((value.latitude === undefined) !== (value.longitude === undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["latitude"], message: "Latitude and longitude must be updated together." });
  }
});

export const SchoolListQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  approvalStatus: SchoolApprovalStatusSchema.optional(),
  operationalStatus: SchoolOperationalStatusSchema.optional(),
  ownership: SchoolOwnershipSchema.optional(),
  level: z.enum(["EARLY_CHILDHOOD", "PRIMARY", "JUNIOR_SECONDARY", "SECONDARY", "SENIOR_SECONDARY", "COMBINED", "TVET", "OTHER"]).optional(),
  instructionMode: SchoolInstructionModeSchema.optional(),
  countyId: z.string().uuid().optional(),
  subCountyId: z.string().uuid().optional(),
  wardId: z.string().uuid().optional(),
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

export const SchoolReviewDecisionSchema = z.object({
  reason: z.string().trim().min(10).max(1000),
}).strict();

export type CreateSchoolInput = z.infer<typeof CreateSchoolSchema>;
export type UpdateSchoolInput = z.infer<typeof UpdateSchoolSchema>;
export type SchoolListQuery = z.infer<typeof SchoolListQuerySchema>;
export type SchoolReviewDecision = z.infer<typeof SchoolReviewDecisionSchema>;
