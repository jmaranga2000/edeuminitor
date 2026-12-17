import assert from "node:assert/strict";
import test from "node:test";
import type { GeoJsonFeatureCollection } from "../contracts/index.ts";
import { validateCompleteGeography } from "./validate-dataset.js";

function feature(code: string, name: string, countyCode?: string, subCountyCode?: string) {
  const properties = {
    code,
    name,
    ...(countyCode ? { countyCode } : {}),
    ...(subCountyCode ? { subCountyCode } : {}),
  };
  return {
    type: "Feature" as const,
    properties,
    geometry: { type: "MultiPolygon" as const, coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] },
  };
}

function dataset(
  counties: GeoJsonFeatureCollection["features"],
  subCounties: GeoJsonFeatureCollection["features"],
  wards: GeoJsonFeatureCollection["features"],
) {
  return [
    { type: "FeatureCollection" as const, features: counties },
    { type: "FeatureCollection" as const, features: subCounties },
    { type: "FeatureCollection" as const, features: wards },
  ] as const;
}

test("complete geography requires all counties and valid parent references", () => {
  const counties = Array.from({ length: 47 }, (_, index) =>
    feature("C" + String(index + 1).padStart(2, "0"), "Test County " + (index + 1)),
  );
  const subCounties = [feature("SC1", "Test Sub-county", "C01")];
  const wards = [feature("W1", "Test Ward", "C01", "SC1")];
  const [c, sc, w] = dataset(counties, subCounties, wards);
  assert.doesNotThrow(() => validateCompleteGeography(c, sc, w));
});

test("geography import rejects duplicate county codes", () => {
  const counties = Array.from({ length: 47 }, (_, index) =>
    feature(index === 1 ? "C01" : "C" + String(index + 1).padStart(2, "0"), "Test County " + (index + 1)),
  );
  const [c, sc, w] = dataset(counties, [feature("SC1", "Test Sub-county", "C01")], [feature("W1", "Test Ward", "C01", "SC1")]);
  assert.throws(() => validateCompleteGeography(c, sc, w), /duplicate county codes/);
});

test("geography import rejects orphan wards", () => {
  const counties = Array.from({ length: 47 }, (_, index) =>
    feature("C" + String(index + 1).padStart(2, "0"), "Test County " + (index + 1)),
  );
  const [c, sc, w] = dataset(counties, [feature("SC1", "Test Sub-county", "C01")], [feature("W1", "Test Ward", "C02", "MISSING")]);
  assert.throws(() => validateCompleteGeography(c, sc, w), /unknown sub-county/);
});
