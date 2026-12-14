import type { GeoJsonFeatureCollection } from "@edumonitor/contracts";

function unique(values: readonly string[], label: string): void {
  if (new Set(values).size !== values.length) {
    throw new Error("Geography snapshot contains duplicate " + label + ".");
  }
}

function required(value: string | undefined, label: string): string {
  if (!value) throw new Error("Geography snapshot is missing " + label + ".");
  return value;
}

export function validateCompleteGeography(
  counties: GeoJsonFeatureCollection,
  subCounties: GeoJsonFeatureCollection,
  wards: GeoJsonFeatureCollection,
): void {
  const countyCodes = counties.features.map((feature) => feature.properties.code);
  unique(countyCodes, "county codes");
  if (countyCodes.length !== 47) {
    throw new Error("A complete Kenya geography snapshot must contain exactly 47 counties.");
  }
  const countySet = new Set(countyCodes);

  const subCountyKeys = subCounties.features.map((feature) => {
    const countyCode = required(feature.properties.countyCode, "sub-county countyCode");
    if (!countySet.has(countyCode)) throw new Error("Sub-county references an unknown county code.");
    return countyCode + ":" + feature.properties.code;
  });
  unique(subCountyKeys, "sub-county codes within counties");
  const subCountySet = new Set(subCountyKeys);

  const wardKeys = wards.features.map((feature) => {
    const countyCode = required(feature.properties.countyCode, "ward countyCode");
    const subCountyCode = required(feature.properties.subCountyCode, "ward subCountyCode");
    const parent = countyCode + ":" + subCountyCode;
    if (!subCountySet.has(parent)) throw new Error("Ward references an unknown sub-county code.");
    return parent + ":" + feature.properties.code;
  });
  unique(wardKeys, "ward codes within sub-counties");
}
