import { z } from "zod";

const DateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(
  (value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value,
  "Date must be a valid calendar date.",
);

export const MonitoringListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  schoolId: z.string().uuid().optional(),
  from: DateOnlySchema.optional(),
  to: DateOnlySchema.optional(),
}).strict().superRefine((query, context) => {
  if (query.from && query.to && query.from > query.to) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "End date must be on or after start date." });
  }
});

export type MonitoringListQuery = z.infer<typeof MonitoringListQuerySchema>;
