import { z } from "zod";

const SchoolLevelSchema = z.enum(["EARLY_CHILDHOOD", "PRIMARY", "JUNIOR_SECONDARY", "SENIOR_SECONDARY", "TVET", "OTHER"]);
const PhoneSchema = z.string().trim().min(7).max(30).regex(/^\+?[0-9 ()-]+$/);
const HoneypotSchema = z.string().max(0).optional().default("");

export const PublicSchoolRegistrationSchema = z.object({
  governmentSchoolCode: z.string().trim().min(1).max(40),
  schoolName: z.string().trim().min(2).max(240),
  ownership: z.enum(["PUBLIC", "PRIVATE", "COMMUNITY", "FAITH_BASED", "OTHER"]),
  levels: z.array(SchoolLevelSchema).min(1).max(6).refine((values) => new Set(values).size === values.length),
  instructionMode: z.enum(["DAY", "BOARDING", "MIXED"]),
  countyId: z.string().uuid(),
  subCountyId: z.string().uuid(),
  wardId: z.string().uuid(),
  physicalAddress: z.string().trim().min(5).max(1000),
  latitude: z.number().finite().min(-4.9).max(5.1),
  longitude: z.number().finite().min(33.8).max(42.2),
  contactName: z.string().trim().min(2).max(160),
  contactRole: z.enum(["HEAD_OF_SCHOOL", "SCHOOL_ADMIN", "AUTHORIZED_REPRESENTATIVE", "OTHER"]),
  contactEmail: z.string().trim().email().max(320).transform((value) => value.toLowerCase()),
  contactPhone: PhoneSchema,
  privacyConsent: z.literal(true),
  website: HoneypotSchema,
}).strict();

export const PublicSupportRequestSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(320).transform((value) => value.toLowerCase()),
  topic: z.enum(["GENERAL", "REGISTRATION", "INTEGRATION", "API", "ACCESSIBILITY"]),
  message: z.string().trim().min(20).max(4000),
  privacyConsent: z.literal(true),
  website: HoneypotSchema,
}).strict();

export type PublicSchoolRegistration = z.infer<typeof PublicSchoolRegistrationSchema>;
export type PublicSupportRequest = z.infer<typeof PublicSupportRequestSchema>;
