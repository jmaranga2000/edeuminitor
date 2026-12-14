import "dotenv/config";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import { validateCompleteGeography } from "@edumonitor/geo";
import {
  GeoJsonFeatureCollectionSchema,
  GeographyDatasetManifestSchema,
} from "@edumonitor/contracts";

const LOCK_NAMESPACE = 41_927;
const LOCK_ID = 3;

function requireText(value: string | undefined, label: string): string {
  if (!value) {
    throw new Error("Dataset is missing " + label + ".");
  }
  return value;
}

async function main(): Promise<void> {
  const inputDirectory = process.argv[2];
  if (!inputDirectory) {
    throw new Error(
      "Usage: pnpm --filter @edumonitor/geospatial-service import-geography -- <approved-dataset-directory>",
    );
  }

  const directory = resolve(inputDirectory);
  const manifestBytes = await readFile(resolve(directory, "dataset-manifest.json"));
  const countyBytes = await readFile(resolve(directory, "counties.geojson"));
  const subCountyBytes = await readFile(resolve(directory, "sub-counties.geojson"));
  const wardBytes = await readFile(resolve(directory, "wards.geojson"));

  const manifest = GeographyDatasetManifestSchema.parse(JSON.parse(manifestBytes.toString("utf8")));
  const actualHashes = {
    counties: createHash("sha256").update(countyBytes).digest("hex"),
    subCounties: createHash("sha256").update(subCountyBytes).digest("hex"),
    wards: createHash("sha256").update(wardBytes).digest("hex"),
  };
  for (const key of ["counties", "subCounties", "wards"] as const) {
    if (actualHashes[key] !== manifest.sha256[key]) {
      throw new Error("SHA-256 mismatch for " + key + " geography file.");
    }
  }

  const counties = GeoJsonFeatureCollectionSchema.parse(JSON.parse(countyBytes.toString("utf8")));
  const subCounties = GeoJsonFeatureCollectionSchema.parse(JSON.parse(subCountyBytes.toString("utf8")));
  const wards = GeoJsonFeatureCollectionSchema.parse(JSON.parse(wardBytes.toString("utf8")));
  validateCompleteGeography(counties, subCounties, wards);

  const databaseUrl = process.env.DATABASE_URL;
  const actorId = process.env.GEOGRAPHY_IMPORT_ACTOR_ID;
  if (!databaseUrl || !actorId) {
    throw new Error("Set DATABASE_URL and GEOGRAPHY_IMPORT_ACTOR_ID for an accountable geography import.");
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actorId)) {
    throw new Error("GEOGRAPHY_IMPORT_ACTOR_ID must be a valid government user UUID.");
  }

  const datasetChecksum = createHash("sha256").update(manifestBytes).digest("hex");
  const ssl = process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: true } : undefined;
  const pool = new Pool({
    connectionString: databaseUrl,
    ...(ssl ? { ssl } : {}),
    max: 1,
    application_name: "edumonitor-geography-import",
  });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [LOCK_NAMESPACE, LOCK_ID]);

    const authorization = await client.query<{ allowed: boolean }>(
      "SELECT EXISTS (" +
        "SELECT 1 FROM identity.government_users u " +
        "WHERE u.id = $1 AND u.status = 'ACTIVE' AND u.mfa_enrolled_at IS NOT NULL " +
        "AND EXISTS (SELECT 1 FROM identity.government_user_roles ur " +
        "JOIN identity.government_roles r ON r.id = ur.role_id " +
        "JOIN identity.government_role_permissions rp ON rp.role_id = r.id " +
        "JOIN identity.government_permissions p ON p.id = rp.permission_id " +
        "WHERE ur.user_id = u.id AND p.code = 'geography.manage' " +
        "AND (ur.expires_at IS NULL OR ur.expires_at > now())) " +
        "AND EXISTS (SELECT 1 FROM identity.user_geographical_scopes gs " +
        "WHERE gs.user_id = u.id AND gs.scope_type = 'NATIONAL' " +
        "AND (gs.expires_at IS NULL OR gs.expires_at > now()))" +
      ") AS allowed",
      [actorId],
    );
    if (!authorization.rows[0]?.allowed) {
      throw new Error("Geography import requires an active MFA-enrolled national user with geography.manage permission.");
    }

    const countyCodes = counties.features.map((feature) => feature.properties.code);
    const subCountyKeys = subCounties.features.map(
      (feature) => feature.properties.countyCode + ":" + feature.properties.code,
    );
    const wardKeys = wards.features.map(
      (feature) =>
        feature.properties.countyCode + ":" + feature.properties.subCountyCode + ":" + feature.properties.code,
    );

    const countyConflict = await client.query(
      "SELECT c.code FROM geo.counties c JOIN registry.schools s ON s.county_id = c.id " +
        "WHERE c.is_active AND NOT (c.code = ANY($1::text[])) AND s.status NOT IN ('CLOSED', 'ARCHIVED') LIMIT 1",
      [countyCodes],
    );
    const subCountyConflict = await client.query(
      "SELECT sc.code FROM geo.sub_counties sc JOIN geo.counties c ON c.id = sc.county_id " +
        "JOIN registry.schools s ON s.sub_county_id = sc.id " +
        "WHERE sc.is_active AND NOT ((c.code || ':' || sc.code) = ANY($1::text[])) " +
        "AND s.status NOT IN ('CLOSED', 'ARCHIVED') LIMIT 1",
      [subCountyKeys],
    );
    const wardConflict = await client.query(
      "SELECT w.code FROM geo.wards w JOIN geo.sub_counties sc ON sc.id = w.sub_county_id " +
        "JOIN geo.counties c ON c.id = sc.county_id JOIN registry.schools s ON s.ward_id = w.id " +
        "WHERE w.is_active AND NOT ((c.code || ':' || sc.code || ':' || w.code) = ANY($1::text[])) " +
        "AND s.status NOT IN ('CLOSED', 'ARCHIVED') LIMIT 1",
      [wardKeys],
    );
    if (countyConflict.rowCount || subCountyConflict.rowCount || wardConflict.rowCount) {
      throw new Error("Import would deactivate geography assigned to an operational school; reconcile school locations first.");
    }

    await client.query("UPDATE geo.counties SET is_active = false WHERE is_active");
    await client.query("UPDATE geo.sub_counties SET is_active = false WHERE is_active");
    await client.query("UPDATE geo.wards SET is_active = false WHERE is_active");

    for (const feature of counties.features) {
      await client.query(
        "INSERT INTO geo.counties (code, name, geom, source_name, source_version, imported_at, is_active) " +
          "VALUES ($1, $2, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($3), 4326)), $4, $5, now(), true) " +
          "ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, geom = EXCLUDED.geom, " +
          "source_name = EXCLUDED.source_name, source_version = EXCLUDED.source_version, imported_at = now(), is_active = true",
        [feature.properties.code, feature.properties.name, JSON.stringify(feature.geometry), manifest.sourceName, manifest.sourceVersion],
      );
    }

    for (const feature of subCounties.features) {
      const countyCode = requireText(feature.properties.countyCode, "sub-county countyCode");
      await client.query(
        "INSERT INTO geo.sub_counties (county_id, code, name, geom, source_name, source_version, imported_at, is_active) " +
          "SELECT c.id, $2, $3, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($4), 4326)), $5, $6, now(), true " +
          "FROM geo.counties c WHERE c.code = $1 AND c.is_active " +
          "ON CONFLICT (county_id, code) DO UPDATE SET name = EXCLUDED.name, geom = EXCLUDED.geom, " +
          "source_name = EXCLUDED.source_name, source_version = EXCLUDED.source_version, imported_at = now(), is_active = true",
        [countyCode, feature.properties.code, feature.properties.name, JSON.stringify(feature.geometry), manifest.sourceName, manifest.sourceVersion],
      );
    }

    for (const feature of wards.features) {
      const countyCode = requireText(feature.properties.countyCode, "ward countyCode");
      const subCountyCode = requireText(feature.properties.subCountyCode, "ward subCountyCode");
      await client.query(
        "INSERT INTO geo.wards (sub_county_id, code, name, geom, source_name, source_version, imported_at, is_active) " +
          "SELECT sc.id, $3, $4, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($5), 4326)), $6, $7, now(), true " +
          "FROM geo.sub_counties sc JOIN geo.counties c ON c.id = sc.county_id " +
          "WHERE c.code = $1 AND sc.code = $2 AND sc.is_active " +
          "ON CONFLICT (sub_county_id, code) DO UPDATE SET name = EXCLUDED.name, geom = EXCLUDED.geom, " +
          "source_name = EXCLUDED.source_name, source_version = EXCLUDED.source_version, imported_at = now(), is_active = true",
        [countyCode, subCountyCode, feature.properties.code, feature.properties.name, JSON.stringify(feature.geometry), manifest.sourceName, manifest.sourceVersion],
      );
    }

    const strandedSchool = await client.query(
      "SELECT s.id FROM registry.schools s " +
        "LEFT JOIN geo.wards w ON w.id = s.ward_id AND w.is_active " +
        "WHERE s.status NOT IN ('CLOSED', 'ARCHIVED') AND s.approval_status = 'APPROVED' " +
        "AND (s.location IS NULL OR w.geom IS NULL OR NOT ST_Covers(w.geom, s.location::geometry)) LIMIT 1",
    );
    if (strandedSchool.rowCount) {
      throw new Error("Import would leave an approved school outside its ward boundary; reconcile school coordinates first.");
    }

    const imported = await client.query<{ id: string }>(
      "INSERT INTO geo.reference_data_imports " +
        "(source_name, source_version, source_licence, approval_reference, dataset_checksum, counties_count, sub_counties_count, wards_count, imported_by) " +
        "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) " +
        "ON CONFLICT (source_name, source_version, dataset_checksum) DO NOTHING RETURNING id",
      [
        manifest.sourceName,
        manifest.sourceVersion,
        manifest.licence,
        manifest.approvalReference,
        datasetChecksum,
        counties.features.length,
        subCounties.features.length,
        wards.features.length,
        actorId,
      ],
    );
    const importId = imported.rows[0]?.id ?? (await client.query<{ id: string }>(
      "SELECT id FROM geo.reference_data_imports WHERE source_name = $1 AND source_version = $2 AND dataset_checksum = $3",
      [manifest.sourceName, manifest.sourceVersion, datasetChecksum],
    )).rows[0]?.id;
    if (!importId) {
      throw new Error("Could not record geography import metadata.");
    }
    await client.query(
      "INSERT INTO audit.audit_logs (actor_user_id, action, resource_type, resource_id, outcome, details) " +
        "VALUES ($1, 'geography.import', 'reference_data_import', $2, 'SUCCESS', $3::jsonb)",
      [
        actorId,
        importId,
        JSON.stringify({
          sourceName: manifest.sourceName,
          sourceVersion: manifest.sourceVersion,
          approvalReference: manifest.approvalReference,
          datasetChecksum,
          counties: counties.features.length,
          subCounties: subCounties.features.length,
          wards: wards.features.length,
        }),
      ],
    );

    await client.query("COMMIT");
    console.info("Imported verified geography as " + importId + ".");
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error("Geography import failed: " + (error instanceof Error ? error.message : "Unknown error."));
  process.exitCode = 1;
});
