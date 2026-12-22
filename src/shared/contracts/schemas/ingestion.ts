import { z } from "zod";

const IdentifierSchema = z.string().trim().min(1).max(160).regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/);
const DateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(
  (value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value,
  "Date must be a valid calendar date.",
);
const CountSchema = z.number().int().min(0).max(10_000_000);
const NullableCountSchema = CountSchema.nullable();
const MoneySchema = z.string().regex(/^(0|[1-9]\d{0,15})(\.\d{1,2})?$/, "Use a non-negative decimal amount with up to two fractional digits.");
const CodeSchema = z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/);
const StreamCodeSchema = z.string().trim().max(80).regex(/^(|[A-Za-z0-9][A-Za-z0-9._/-]*)$/);
const SuppressionFields = {
  isSuppressed: z.boolean().default(false),
  suppressionReason: z.string().trim().min(1).max(240).nullable().optional(),
};

const IdempotentInputSchema = z.object({
  contractVersion: z.literal(1).default(1),
  idempotencyKey: z.string().trim().min(1).max(200),
}).strict();

export const SchoolProfileIngestionSchema = IdempotentInputSchema.extend({
  sourceRecordId: IdentifierSchema,
  schoolName: z.string().trim().min(2).max(240),
  physicalAddress: z.string().trim().min(1).max(1000).nullable(),
  locality: z.string().trim().max(160).nullable(),
  schoolLevel: z.enum(["PRIMARY", "SECONDARY"]).optional(),
  instructionMode: z.enum(["DAY", "BOARDING", "MIXED"]).optional(),
  latitude: z.number().finite().min(-90).max(90).nullable(),
  longitude: z.number().finite().min(-180).max(180).nullable(),
  reportedAt: z.string().datetime({ offset: true }),
}).strict().superRefine((value, context) => {
  if ((value.latitude === null) !== (value.longitude === null)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: [value.latitude === null ? "latitude" : "longitude"],
      message: "Latitude and longitude must be supplied together.",
    });
  }
});

export const AttendanceIngestionSchema = IdempotentInputSchema.extend({
  academicYearId: IdentifierSchema,
  attendanceDate: DateOnlySchema,
  gradeCode: CodeSchema,
  streamCode: StreamCodeSchema.optional().default(""),
  enrolledCount: CountSchema,
  presentCount: CountSchema,
  absentCount: CountSchema,
  lateCount: CountSchema.optional().default(0),
  excusedCount: CountSchema.optional().default(0),
  unknownCount: CountSchema.optional().default(0),
  correctionReason: z.string().trim().min(5).max(500).optional(),
}).strict().superRefine((value, context) => {
  if (value.presentCount + value.absentCount + value.unknownCount > value.enrolledCount) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["enrolledCount"], message: "Present, absent, and unknown counts cannot exceed enrolled count." });
  }
  if (value.lateCount > value.presentCount) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["lateCount"], message: "Late learners cannot exceed learners marked present." });
  }
});

export const StaffAttendanceIngestionSchema = IdempotentInputSchema.extend({
  attendanceDate: DateOnlySchema,
  staffCategoryCode: CodeSchema,
  totalCount: CountSchema,
  presentCount: CountSchema,
  absentCount: CountSchema,
  onLeaveCount: CountSchema.optional().default(0),
  unknownCount: CountSchema.optional().default(0),
  correctionReason: z.string().trim().min(5).max(500).optional(),
}).strict().superRefine((value, context) => {
  if (value.presentCount + value.absentCount + value.onLeaveCount + value.unknownCount > value.totalCount) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["totalCount"], message: "Staff attendance categories cannot exceed total staff." });
  }
});

export const EnrollmentIngestionSchema = IdempotentInputSchema.extend({
  sourceSnapshotId: IdentifierSchema,
  academicYearId: IdentifierSchema,
  asOfDate: DateOnlySchema,
  totalEnrolledCount: NullableCountSchema.optional(),
  grades: z.array(z.object({
    gradeCode: CodeSchema,
    schoolLevel: z.enum(["EARLY_CHILDHOOD", "PRIMARY", "JUNIOR_SECONDARY", "SENIOR_SECONDARY", "TVET", "OTHER"]).optional(),
    streamCode: StreamCodeSchema.optional().default(""),
    genderCode: z.enum(["FEMALE", "MALE", "OTHER", "NOT_REPORTED"]),
    enrolledCount: NullableCountSchema,
    activeCount: NullableCountSchema.optional(),
    withdrawnCount: NullableCountSchema.optional(),
    ...SuppressionFields,
  }).strict()).max(500),
}).strict().superRefine((value, context) => {
  for (const [index, grade] of value.grades.entries()) {
    if (grade.isSuppressed && grade.enrolledCount !== null) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["grades", index, "enrolledCount"], message: "Suppressed enrollment values must be null." });
    }
    if (!grade.isSuppressed && grade.enrolledCount === null) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["grades", index, "enrolledCount"], message: "Use suppression fields when a count is withheld." });
    }
  }
});

export const StaffIngestionSchema = IdempotentInputSchema.extend({
  sourceSnapshotId: IdentifierSchema,
  academicYearId: IdentifierSchema,
  asOfDate: DateOnlySchema,
  categories: z.array(z.object({
    categoryCode: CodeSchema,
    employmentStatus: z.enum(["PERMANENT", "CONTRACT", "TEMPORARY", "VOLUNTEER", "OTHER"]),
    genderCode: z.enum(["FEMALE", "MALE", "OTHER", "NOT_REPORTED"]),
    staffCount: NullableCountSchema,
    ...SuppressionFields,
  }).strict()).max(500),
}).strict().superRefine((value, context) => {
  for (const [index, category] of value.categories.entries()) {
    if (category.isSuppressed && category.staffCount !== null) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["categories", index, "staffCount"], message: "Suppressed staff values must be null." });
    }
    if (!category.isSuppressed && category.staffCount === null) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["categories", index, "staffCount"], message: "Use suppression fields when a count is withheld." });
    }
  }
});

export const FeeStructureIngestionSchema = IdempotentInputSchema.extend({
  sourceRecordId: IdentifierSchema,
  academicYearId: IdentifierSchema,
  code: CodeSchema,
  name: z.string().trim().min(1).max(160),
  currency: z.string().trim().length(3).regex(/^[A-Z]{3}$/).default("KES"),
  status: z.enum(["DRAFT", "APPROVED", "ACTIVE", "ARCHIVED"]),
  effectiveFrom: DateOnlySchema,
  effectiveTo: DateOnlySchema.nullable().optional(),
  items: z.array(z.object({
    itemCode: CodeSchema,
    description: z.string().trim().min(1).max(200),
    amount: MoneySchema,
    gradeCode: CodeSchema.optional(),
    termCode: CodeSchema.optional(),
    isMandatory: z.boolean().default(true),
  }).strict()).min(1).max(500),
}).strict().superRefine((value, context) => {
  if (value.effectiveTo && value.effectiveTo < value.effectiveFrom) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["effectiveTo"], message: "Effective end date must not precede the start date." });
  }
});

export const FinanceTransactionIngestionSchema = IdempotentInputSchema.extend({
  externalTransactionId: IdentifierSchema,
  academicYearId: IdentifierSchema,
  feeStructureSourceRecordId: IdentifierSchema.optional(),
  studentReferenceHash: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  transactionType: z.enum(["PAYMENT", "REFUND", "REVERSAL", "CHARGE"]),
  paymentChannel: z.enum(["BANK", "MPESA", "CASH", "CHEQUE", "OTHER"]).nullable().optional(),
  currency: z.string().trim().length(3).regex(/^[A-Z]{3}$/).default("KES"),
  amount: MoneySchema,
  status: z.enum(["PENDING", "CONFIRMED", "FAILED", "REVERSED", "RETURNED"]),
  occurredAt: z.string().datetime({ offset: true }),
  correlationId: z.string().uuid().optional(),
}).strict();

export const FinanceSummaryIngestionSchema = IdempotentInputSchema.extend({
  sourceRecordId: IdentifierSchema,
  academicYearId: IdentifierSchema,
  periodStart: DateOnlySchema,
  periodEnd: DateOnlySchema,
  currency: z.string().trim().length(3).regex(/^[A-Z]{3}$/).default("KES"),
  expectedAmount: MoneySchema.nullable(),
  confirmedCollectionsAmount: MoneySchema.nullable(),
  refundsAmount: MoneySchema.nullable(),
  reversalsAmount: MoneySchema.nullable(),
  outstandingAmount: MoneySchema.nullable(),
  reportedAt: z.string().datetime({ offset: true }),
}).strict().superRefine((value, context) => {
  if (value.periodEnd < value.periodStart) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["periodEnd"], message: "Period end must be on or after period start." });
  }
});

export type SchoolProfileIngestion = z.infer<typeof SchoolProfileIngestionSchema>;
export type AttendanceIngestion = z.infer<typeof AttendanceIngestionSchema>;
export type StaffAttendanceIngestion = z.infer<typeof StaffAttendanceIngestionSchema>;
export type EnrollmentIngestion = z.infer<typeof EnrollmentIngestionSchema>;
export type StaffIngestion = z.infer<typeof StaffIngestionSchema>;
export type FeeStructureIngestion = z.infer<typeof FeeStructureIngestionSchema>;
export type FinanceTransactionIngestion = z.infer<typeof FinanceTransactionIngestionSchema>;
export type FinanceSummaryIngestion = z.infer<typeof FinanceSummaryIngestionSchema>;
