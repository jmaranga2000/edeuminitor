import { z } from "zod";

const UserGeographyScopeSchema = z.discriminatedUnion("level", [
  z.object({ level: z.literal("NATIONAL") }).strict(),
  z.object({ level: z.literal("COUNTY"), countyId: z.string().uuid() }).strict(),
  z.object({ level: z.literal("SUB_COUNTY"), subCountyId: z.string().uuid() }).strict(),
  z.object({ level: z.literal("WARD"), wardId: z.string().uuid() }).strict(),
  z.object({ level: z.literal("SCHOOL"), schoolId: z.string().uuid() }).strict(),
]);

const GovernmentUserFields = {
  issuer: z.string().url().max(500),
  subject: z.string().trim().min(1).max(255),
  email: z.string().email().max(320).nullable(),
  displayName: z.string().trim().min(1).max(200),
  roleCodes: z.array(z.string().regex(/^[A-Z][A-Z0-9_]*$/)).min(1).max(20).refine((values) => new Set(values).size === values.length, "Roles must be unique."),
  geographyScopes: z.array(UserGeographyScopeSchema).max(100),
};

export const CreateGovernmentUserSchema = z.object(GovernmentUserFields).strict();
export const UpdateGovernmentUserAccessSchema = z.object({
  status: z.enum(["INVITED", "ACTIVE", "SUSPENDED", "DISABLED"]),
  roleCodes: GovernmentUserFields.roleCodes,
  geographyScopes: GovernmentUserFields.geographyScopes,
}).strict();

export type CreateGovernmentUserInput = z.infer<typeof CreateGovernmentUserSchema>;
export type UpdateGovernmentUserAccessInput = z.infer<typeof UpdateGovernmentUserAccessSchema>;

