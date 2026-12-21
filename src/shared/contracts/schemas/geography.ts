import { z } from "zod";

export const GeographyLevelSchema = z.enum(["COUNTY", "SUB_COUNTY", "WARD"]);
export const GeographyFeaturePropertiesSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(160),
  countyCode: z.string().trim().min(1).max(30).optional(),
  subCountyCode: z.string().trim().min(1).max(30).optional(),
});

export const GeoJsonGeometrySchema = z.object({
  type: z.enum(["Polygon", "MultiPolygon"]),
  coordinates: z.array(z.unknown()).min(1),
}).passthrough();

export const GeoJsonFeatureSchema = z.object({
  type: z.literal("Feature"),
  id: z.union([z.string(), z.number()]).optional(),
  properties: GeographyFeaturePropertiesSchema,
  geometry: GeoJsonGeometrySchema.nullable(),
});

export const GeoJsonFeatureCollectionSchema = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(GeoJsonFeatureSchema).min(1),
});

export const GeoSchoolQuerySchema = z.object({
  countyId: z.string().uuid().optional(),
  subCountyId: z.string().uuid().optional(),
  wardId: z.string().uuid().optional(),
  ownership: z.enum(["PUBLIC", "PRIVATE", "COMMUNITY", "FAITH_BASED", "OTHER"]).optional(),
  level: z.enum(["EARLY_CHILDHOOD", "PRIMARY", "JUNIOR_SECONDARY", "SECONDARY", "SENIOR_SECONDARY", "COMBINED", "TVET", "OTHER"]).optional(),
  instructionMode: z.enum(["DAY", "BOARDING", "MIXED", "NOT_RECORDED"]).optional(),
  west: z.coerce.number().min(-180).max(180).optional(),
  south: z.coerce.number().min(-90).max(90).optional(),
  east: z.coerce.number().min(-180).max(180).optional(),
  north: z.coerce.number().min(-90).max(90).optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
}).strict().superRefine((value, context) => {
  const bounds = [value.west, value.south, value.east, value.north];
  const supplied = bounds.filter((item) => item !== undefined).length;
  if (supplied !== 0 && supplied !== 4) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Supply all four viewport bounds or none." });
  }
  if (value.west !== undefined && value.east !== undefined && value.west >= value.east) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["east"], message: "East must be east of west." });
  }
  if (value.south !== undefined && value.north !== undefined && value.south >= value.north) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["north"], message: "North must be north of south." });
  }
});

export const GeographyDatasetManifestSchema = z.object({
  sourceName: z.string().trim().min(3).max(200),
  sourceVersion: z.string().trim().min(1).max(100),
  licence: z.string().trim().min(3).max(300),
  approvalReference: z.string().trim().min(3).max(200),
  completeSnapshot: z.literal(true),
  coordinateReferenceSystem: z.literal("EPSG:4326"),
  sha256: z.object({
    counties: z.string().regex(/^[a-f0-9]{64}$/),
    subCounties: z.string().regex(/^[a-f0-9]{64}$/),
    wards: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(),
}).strict();

export type GeoJsonFeatureCollection = z.infer<typeof GeoJsonFeatureCollectionSchema>;
export type GeoSchoolQuery = z.infer<typeof GeoSchoolQuerySchema>;
export type GeographyDatasetManifest = z.infer<typeof GeographyDatasetManifestSchema>;
