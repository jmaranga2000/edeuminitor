import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

type AreaLevel = "county" | "constituency" | "ward";
type AreaCode = {
  code: string;
  name: string;
  level: AreaLevel;
  county_code?: string;
  constituency_code?: string;
};
type TopologyGeometry = {
  type: "Polygon" | "MultiPolygon";
  arcs: number[][] | number[][][];
  properties: Record<string, unknown>;
};
type Topology = {
  type: "Topology";
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: number[][][];
  objects: Record<string, { type: "GeometryCollection"; geometries: TopologyGeometry[] }>;
};
type Position = [number, number];
type GeoJsonGeometry = { type: "Polygon" | "MultiPolygon"; coordinates: Position[][] | Position[][][] };
type SourceFeature = { properties: Record<string, unknown>; geometry: GeoJsonGeometry | null };
type Feature = {
  type: "Feature";
  properties: { code: string; name: string; countyCode?: string; subCountyCode?: string };
  geometry: GeoJsonGeometry | null;
};
type FeatureCollection = { type: "FeatureCollection"; features: Feature[] };
type OfficialWard = { countyCode: string; subCountyCode: string; code: string; name: string };

const root = resolve(process.cwd());
const sourceDirectory = resolve(root, "database/reference-data/kenya/source");
const outputDirectory = resolve(root, "database/reference-data/kenya/iebc-2022");
const knownMissingGeometryCodes = ["0216", "0756"];

async function json<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, "utf8")) as T;
}

function requireRecord<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error("Geography source is missing " + label + ".");
  return value;
}

function topologyFeatures(topology: Topology): SourceFeature[] {
  const object = Object.values(topology.objects)[0];
  if (!object || object.type !== "GeometryCollection") throw new Error("Unsupported TopoJSON object.");

  const arcs = topology.arcs.map((deltaArc) => {
    let x = 0;
    let y = 0;
    return deltaArc.map(([deltaX, deltaY]) => {
      x += deltaX ?? 0;
      y += deltaY ?? 0;
      return [
        x * topology.transform.scale[0] + topology.transform.translate[0],
        y * topology.transform.scale[1] + topology.transform.translate[1],
      ] as Position;
    });
  });

  function stitch(references: number[]): Position[] {
    const output: Position[] = [];
    for (const reference of references) {
      const arcIndex = reference < 0 ? ~reference : reference;
      const decoded = requireRecord(arcs[arcIndex], "topology arc " + arcIndex);
      const points = reference < 0 ? [...decoded].reverse() : decoded;
      output.push(...(output.length ? points.slice(1) : points));
    }
    return output;
  }

  return object.geometries.map((geometry) => {
    const coordinates = geometry.type === "Polygon"
      ? (geometry.arcs as number[][]).map(stitch)
      : (geometry.arcs as number[][][]).map((polygon) => polygon.map(stitch));
    return {
      type: "Feature",
      properties: geometry.properties,
      geometry: { type: geometry.type, coordinates } as GeoJsonGeometry,
    };
  });
}

function parseOfficialWards(source: string): OfficialWard[] {
  const rows: OfficialWard[] = [];
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^(\d{3})\s+(.+?)\s+(\d{3})\s+(.+?)\s+(\d{4})\s+(.+?)\s+[\d,]+$/);
    if (!match) continue;
    rows.push({ countyCode: match[1]!, subCountyCode: match[3]!, code: match[5]!, name: match[6]! });
  }
  if (rows.length !== 1450) throw new Error("The IEBC reference must contain exactly 1,450 ward rows.");
  if (new Set(rows.map((row) => row.code)).size !== 1450) throw new Error("The IEBC reference contains duplicate ward codes.");
  return rows;
}

function titleCase(value: string): string {
  return value.toLocaleLowerCase("en").replace(/(^|[\s/'()-])([a-z])/g, (_match, boundary: string, letter: string) => boundary + letter.toLocaleUpperCase("en"));
}

function codeMap(codes: AreaCode[], level: AreaLevel): Map<string, AreaCode> {
  return new Map(codes.filter((row) => row.level === level).map((row) => [row.code, row]));
}

function geometryMap(features: SourceFeature[], field: string): Map<string, SourceFeature> {
  const rows = new Map<string, SourceFeature>();
  for (const feature of features) {
    const value = feature.properties[field];
    if (typeof value !== "string" || !value) throw new Error("Topology feature is missing " + field + ".");
    if (rows.has(value)) throw new Error("Topology contains duplicate " + field + " " + value + ".");
    rows.set(value, feature);
  }
  return rows;
}

function featureCollection(features: Feature[]): FeatureCollection {
  return { type: "FeatureCollection", features };
}

async function writeSnapshot(name: string, collection: FeatureCollection): Promise<Buffer> {
  const bytes = Buffer.from(JSON.stringify(collection) + "\n", "utf8");
  await writeFile(resolve(outputDirectory, name), bytes);
  return bytes;
}

async function main(): Promise<void> {
  const [codes, countyTopology, constituencyTopology, referenceText] = await Promise.all([
    json<AreaCode[]>(resolve(sourceDirectory, "codes.json")),
    json<Topology>(resolve(sourceDirectory, "counties.topojson")),
    json<Topology>(resolve(sourceDirectory, "constituencies.topojson")),
    readFile(resolve(sourceDirectory, "reference/iebc-2022-registered-voters-per-caw.txt"), "utf8"),
  ]);

  const countyCodeMap = codeMap(codes, "county");
  const subCountyCodeMap = codeMap(codes, "constituency");
  const wardCodeMap = codeMap(codes, "ward");
  const countyGeometry = geometryMap(topologyFeatures(countyTopology), "code");
  const subCountyGeometry = geometryMap(topologyFeatures(constituencyTopology), "code");
  if (countyCodeMap.size !== 47 || countyGeometry.size !== 47) throw new Error("County source must contain exactly 47 counties and boundaries.");
  if (subCountyCodeMap.size !== 290 || subCountyGeometry.size !== 290) throw new Error("Constituency source must contain exactly 290 constituencies and boundaries.");

  const counties = [...countyGeometry].map(([code, feature]) => {
    const source = requireRecord(countyCodeMap.get(code), "county code " + code);
    return { type: "Feature" as const, properties: { code, name: source.name }, geometry: feature.geometry };
  });
  const subCounties = [...subCountyGeometry].map(([code, feature]) => {
    const source = requireRecord(subCountyCodeMap.get(code), "constituency code " + code);
    const countyCode = requireRecord(source.county_code, "parent county for " + code);
    if (String(feature.properties.county_code) !== countyCode) throw new Error("Constituency parent mismatch for " + code + ".");
    return { type: "Feature" as const, properties: { code, name: source.name, countyCode }, geometry: feature.geometry };
  });

  const officialWards = parseOfficialWards(referenceText);
  const wardGeometry = new Map<string, Feature>();
  let rawWardGeometryCount = 0;
  for (let number = 1; number <= 47; number += 1) {
    const countyCode = String(number).padStart(3, "0");
    const topology = await json<Topology>(resolve(sourceDirectory, "wards", countyCode + ".topojson"));
    const features = topologyFeatures(topology);
    rawWardGeometryCount += features.length;
    for (const feature of features) {
      const code = String(feature.properties.code ?? "");
      if (!/^\d{4}$/.test(code)) continue;
      if (wardGeometry.has(code)) throw new Error("Ward boundary code is duplicated: " + code + ".");
      wardGeometry.set(code, feature);
    }
  }
  if (rawWardGeometryCount !== 1450) throw new Error("Ward boundary source must contain exactly 1,450 source polygons.");

  const wardFeatures = officialWards.map((row): Feature => {
    const county = countyCodeMap.get(row.countyCode);
    const subCounty = subCountyCodeMap.get(row.subCountyCode);
    if (!county || !subCounty || subCounty.county_code !== row.countyCode) {
      throw new Error("IEBC ward references an unknown or mismatched parent for " + row.code + ".");
    }
    const source = wardCodeMap.get(row.code);
    if (source && (source.county_code !== row.countyCode || source.constituency_code !== row.subCountyCode)) {
      throw new Error("IEBC ward parent mismatch for " + row.code + ".");
    }
    const sourceBoundary = wardGeometry.get(row.code);
    if (sourceBoundary && (
      String(sourceBoundary.properties.county_code) !== row.countyCode ||
      String(sourceBoundary.properties.constituency_code) !== row.subCountyCode
    )) throw new Error("Ward boundary parent mismatch for " + row.code + ".");
    return {
      type: "Feature",
      properties: {
        code: row.code,
        name: source?.name ?? titleCase(row.name),
        countyCode: row.countyCode,
        subCountyCode: row.subCountyCode,
      },
      geometry: sourceBoundary?.geometry ?? null,
    };
  });

  const missingGeometryCodes = wardFeatures.filter((feature) => feature.geometry === null).map((feature) => feature.properties.code).sort();
  if (JSON.stringify(missingGeometryCodes) !== JSON.stringify([...knownMissingGeometryCodes].sort())) {
    throw new Error("Ward geometry gaps changed; inspect the source before building a new snapshot: " + missingGeometryCodes.join(", "));
  }

  await mkdir(outputDirectory, { recursive: true });
  const outputBytes = await Promise.all([
    writeSnapshot("counties.geojson", featureCollection(counties)),
    writeSnapshot("sub-counties.geojson", featureCollection(subCounties)),
    writeSnapshot("wards.geojson", featureCollection(wardFeatures)),
  ]);
  const manifest = {
    sourceName: "IEBC 2022 and American Red Cross Kenya ward boundaries",
    sourceVersion: "IEBC-2022-ARC-2016-adapted-2026",
    licence: "CC BY 4.0 for American Red Cross boundary geometry; see PROVENANCE.md",
    approvalReference: "EDUMONITOR-GEOGRAPHY-USER-REQUEST",
    completeSnapshot: true,
    coordinateReferenceSystem: "EPSG:4326",
    sha256: {
      counties: createHash("sha256").update(outputBytes[0]!).digest("hex"),
      subCounties: createHash("sha256").update(outputBytes[1]!).digest("hex"),
      wards: createHash("sha256").update(outputBytes[2]!).digest("hex"),
    },
  };
  await writeFile(resolve(outputDirectory, "dataset-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.info("Prepared Kenya geography snapshot: 47 counties, 290 constituencies, 1,450 wards (2 wards have no verified polygon).");
}

void main().catch((error: unknown) => {
  console.error("Could not prepare Kenya geography: " + (error instanceof Error ? error.message : "Unknown error."));
  process.exitCode = 1;
});
