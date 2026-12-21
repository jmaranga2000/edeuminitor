import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  AuditLogModel,
  CountyModel,
  GeographyImportModel,
  GovernmentUserModel,
  SchoolModel,
  SubCountyModel,
  WardModel,
  closeMongo,
  connectMongo,
  ensureMongoIndexes,
  withMongoTransaction,
} from "../../shared/database/index";
import { validateCompleteGeography } from "../../shared/geo/index";
import { GeoJsonFeatureCollectionSchema, GeographyDatasetManifestSchema } from "../../shared/contracts/index";

type JsonRecord = Record<string, unknown>;
type GeographyFeature = { properties: JsonRecord; geometry: unknown };

function record(value: unknown): JsonRecord {
  return typeof value === "object" && value !== null ? value as JsonRecord : {};
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Dataset is missing " + label + ".");
  return value.trim();
}

function featureProperties(feature: GeographyFeature): JsonRecord {
  return feature.properties;
}

function schoolLocation(school: JsonRecord): number[] | null {
  const location = record(school.location);
  const coordinates = location.coordinates;
  return Array.isArray(coordinates) && coordinates.length === 2 &&
    typeof coordinates[0] === "number" && typeof coordinates[1] === "number"
    ? coordinates as number[]
    : null;
}

async function main(): Promise<void> {
  const inputDirectory = process.argv[2];
  if (!inputDirectory) throw new Error("Usage: npm run import-geography -- <approved-dataset-directory> (from the repository root)");
  const directory = resolve(inputDirectory);
  const [manifestBytes, countyBytes, subCountyBytes, wardBytes] = await Promise.all([
    readFile(resolve(directory, "dataset-manifest.json")),
    readFile(resolve(directory, "counties.geojson")),
    readFile(resolve(directory, "sub-counties.geojson")),
    readFile(resolve(directory, "wards.geojson")),
  ]);

  const manifest = GeographyDatasetManifestSchema.parse(JSON.parse(manifestBytes.toString("utf8")));
  const actualHashes = {
    counties: createHash("sha256").update(countyBytes).digest("hex"),
    subCounties: createHash("sha256").update(subCountyBytes).digest("hex"),
    wards: createHash("sha256").update(wardBytes).digest("hex"),
  };
  for (const key of ["counties", "subCounties", "wards"] as const) {
    if (actualHashes[key] !== manifest.sha256[key]) throw new Error("SHA-256 mismatch for " + key + " geography file.");
  }

  const counties = GeoJsonFeatureCollectionSchema.parse(JSON.parse(countyBytes.toString("utf8")));
  const subCounties = GeoJsonFeatureCollectionSchema.parse(JSON.parse(subCountyBytes.toString("utf8")));
  const wards = GeoJsonFeatureCollectionSchema.parse(JSON.parse(wardBytes.toString("utf8")));
  validateCompleteGeography(counties, subCounties, wards, {
    subCountyCount: 290,
    wardCount: 1450,
    missingWardGeometryCodes: ["0216", "0756"],
  });
  const actorId = process.env.GEOGRAPHY_IMPORT_ACTOR_ID;
  if (!actorId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actorId)) {
    throw new Error("Set GEOGRAPHY_IMPORT_ACTOR_ID to the UUID of an authorized government user.");
  }

  await connectMongo("edumonitor-geography-import");
  try {
    await ensureMongoIndexes();
    const actorRaw = await GovernmentUserModel.findOne({
      _id: actorId,
      status: "ACTIVE",
      mfaEnrolledAt: { $ne: null },
      permissions: "geography.manage",
      geographyScopes: { $elemMatch: { level: "NATIONAL" } },
    }).select("_id").lean().exec();
    if (!actorRaw) throw new Error("Geography import requires an active MFA-enrolled national user with geography.manage permission.");

    const datasetChecksum = createHash("sha256").update(manifestBytes).digest("hex");
    const countyFeatures = counties.features as unknown as GeographyFeature[];
    const subCountyFeatures = subCounties.features as unknown as GeographyFeature[];
    const wardFeatures = wards.features as unknown as GeographyFeature[];
    const countyCodes = new Set(countyFeatures.map((feature) => requiredString(feature.properties.code, "county code")));
    const subCountyKeys = new Set(subCountyFeatures.map((feature) =>
      requiredString(feature.properties.countyCode, "sub-county countyCode") + ":" + requiredString(feature.properties.code, "sub-county code")));
    const wardKeys = new Set(wardFeatures.map((feature) =>
      requiredString(feature.properties.countyCode, "ward countyCode") + ":" +
      requiredString(feature.properties.subCountyCode, "ward subCountyCode") + ":" + requiredString(feature.properties.code, "ward code")));

    await withMongoTransaction(async (session) => {
      const existingSchools = await SchoolModel.find({ status: { $nin: ["CLOSED", "ARCHIVED"] } }).lean().session(session).exec();
      const countiesBefore = await CountyModel.find().lean().session(session).exec();
      const subCountiesBefore = await SubCountyModel.find().lean().session(session).exec();
      const wardsBefore = await WardModel.find().lean().session(session).exec();
      const countyById = new Map(countiesBefore.map((row) => [String(record(row)._id), String(record(row).code)]));
      const subCountyById = new Map(subCountiesBefore.map((row) => [String(record(row)._id), {
        code: String(record(row).code), countyId: String(record(row).parentId ?? ""),
      }]));
      const wardById = new Map(wardsBefore.map((row) => [String(record(row)._id), {
        code: String(record(row).code), subCountyId: String(record(row).parentId ?? ""),
      }]));

      for (const raw of existingSchools) {
        const school = record(raw);
        const countyCode = countyById.get(String(school.countyId));
        const subCounty = subCountyById.get(String(school.subCountyId));
        const ward = wardById.get(String(school.wardId));
        if (!countyCode || !subCounty || !ward || subCounty.countyId !== String(school.countyId) ||
          ward.subCountyId !== String(school.subCountyId) || !countyCodes.has(countyCode) ||
          !subCountyKeys.has(countyCode + ":" + subCounty.code)) {
          throw new Error("Import would deactivate geography assigned to an operational school; reconcile school locations first.");
        }
        const subCountyKey = countyCode + ":" + subCounty.code;
        if (!wardKeys.has(subCountyKey + ":" + ward.code)) {
          throw new Error("Import would deactivate geography assigned to an operational school; reconcile school locations first.");
        }
      }

      await CountyModel.updateMany({}, { $set: { isActive: false } }, { session }).exec();
      await SubCountyModel.updateMany({}, { $set: { isActive: false } }, { session }).exec();
      await WardModel.updateMany({}, { $set: { isActive: false } }, { session }).exec();

      const existingCountyIds = new Map(countiesBefore.map((row) => [
        String(record(row).code), String(record(row)._id),
      ]));
      const countyIds = new Map<string, string>();
      const countyOperations = countyFeatures.map((feature) => {
        const properties = featureProperties(feature);
        const code = requiredString(properties.code, "county code");
        const countyId = existingCountyIds.get(code) ?? randomUUID();
        const importedAt = new Date();
        countyIds.set(code, countyId);
        return {
          updateOne: {
            filter: { code },
            update: {
              $set: {
                name: requiredString(properties.name, "county name"), geometry: feature.geometry,
                ancestors: [], sourceName: manifest.sourceName, sourceVersion: manifest.sourceVersion,
                importedAt, isActive: true,
              },
              $setOnInsert: { _id: countyId },
            },
            upsert: true,
          },
        };
      });
      await CountyModel.bulkWrite(countyOperations, { session, ordered: true });

      const existingSubCountyIds = new Map(subCountiesBefore.map((row) => [
        String(record(row).parentId) + ":" + String(record(row).code), String(record(row)._id),
      ]));
      const subCountyIds = new Map<string, string>();
      const subCountyOperations = subCountyFeatures.map((feature) => {
        const properties = featureProperties(feature);
        const countyCode = requiredString(properties.countyCode, "sub-county countyCode");
        const countyId = countyIds.get(countyCode);
        if (!countyId) throw new Error("Sub-county references a county that was not imported.");
        const code = requiredString(properties.code, "sub-county code");
        const key = countyCode + ":" + code;
        const subCountyId = existingSubCountyIds.get(countyId + ":" + code) ?? randomUUID();
        const importedAt = new Date();
        subCountyIds.set(key, subCountyId);
        return {
          updateOne: {
            filter: { parentId: countyId, code },
            update: {
              $set: {
                name: requiredString(properties.name, "sub-county name"), parentId: countyId,
                ancestors: [countyId], geometry: feature.geometry, sourceName: manifest.sourceName,
                sourceVersion: manifest.sourceVersion, importedAt, isActive: true,
              },
              $setOnInsert: { _id: subCountyId },
            },
            upsert: true,
          },
        };
      });
      await SubCountyModel.bulkWrite(subCountyOperations, { session, ordered: true });

      const wardOperations = wardFeatures.map((feature) => {
        const properties = featureProperties(feature);
        const countyCode = requiredString(properties.countyCode, "ward countyCode");
        const subCountyCode = requiredString(properties.subCountyCode, "ward subCountyCode");
        const subCountyId = subCountyIds.get(countyCode + ":" + subCountyCode);
        const countyId = countyIds.get(countyCode);
        if (!subCountyId || !countyId) throw new Error("Ward references a parent that was not imported.");
        const code = requiredString(properties.code, "ward code");
        const importedAt = new Date();
        return {
          updateOne: {
            filter: { parentId: subCountyId, code },
            update: {
              $set: {
                name: requiredString(properties.name, "ward name"), parentId: subCountyId,
                ancestors: [countyId, subCountyId], geometry: feature.geometry,
                sourceName: manifest.sourceName, sourceVersion: manifest.sourceVersion,
                importedAt, isActive: true,
              },
              $setOnInsert: { _id: randomUUID() },
            },
            upsert: true,
          },
        };
      });
      await WardModel.bulkWrite(wardOperations, { session, ordered: true });

      for (const raw of existingSchools) {
        const school = record(raw);
        if (school.status !== "ACTIVE" || school.approvalStatus !== "APPROVED") continue;
        const coordinates = schoolLocation(school);
        const wardId = String(school.wardId ?? "");
        const covered = coordinates ? await WardModel.findOne({
          _id: wardId,
          isActive: true,
          geometry: { $geoIntersects: { $geometry: { type: "Point", coordinates } } },
        }).session(session).select("_id").lean().exec() : null;
        if (!covered) throw new Error("Import would leave an approved school outside its ward boundary; reconcile school coordinates first.");
      }

      const imported = await GeographyImportModel.findOneAndUpdate({ sourceName: manifest.sourceName, sourceVersion: manifest.sourceVersion, datasetChecksum }, {
        $setOnInsert: {
          _id: randomUUID(), sourceName: manifest.sourceName, sourceVersion: manifest.sourceVersion,
          licence: manifest.licence, approvalReference: manifest.approvalReference, datasetChecksum,
          countyCount: countyFeatures.length, subCountyCount: subCountyFeatures.length, wardCount: wardFeatures.length,
          importedBy: actorId, importedAt: new Date(),
        },
      }, { upsert: true, returnDocument: "after", session }).lean().exec();
      if (!imported) throw new Error("Could not record geography import metadata.");
      const importId = String(record(imported)._id);
      await AuditLogModel.create([{
        _id: randomUUID(), actorUserId: actorId, action: "geography.import", resourceType: "reference_data_import",
        resourceId: importId, outcome: "SUCCESS", details: {
          sourceName: manifest.sourceName, sourceVersion: manifest.sourceVersion,
          approvalReference: manifest.approvalReference, datasetChecksum,
          counties: countyFeatures.length, subCounties: subCountyFeatures.length, wards: wardFeatures.length,
        },
      }], { session });
      console.info("Imported verified geography as " + importId + ".");
    });
  } finally {
    await closeMongo();
  }
}

void main().catch((error: unknown) => {
  console.error("Geography import failed: " + (error instanceof Error ? error.message : "Unknown error."));
  process.exitCode = 1;
});
