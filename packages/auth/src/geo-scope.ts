import type { GeographyScope } from "./principal.js";

export type GeographyEntity = "COUNTY" | "SUB_COUNTY" | "WARD";

export function geographyScopePredicate(
  entity: GeographyEntity,
  alias: string,
  scopes: readonly GeographyScope[],
  startParameter = 1,
): { sql: string; values: string[] } {
  if (!/^[a-z][a-z0-9_]*$/.test(alias)) {
    throw new Error("Invalid SQL alias.");
  }
  if (scopes.some((scope) => scope.level === "NATIONAL")) {
    return { sql: "TRUE", values: [] };
  }

  const clauses: string[] = [];
  const values: string[] = [];
  for (const scope of scopes) {
    values.push(
      scope.level === "COUNTY" ? scope.countyId :
      scope.level === "SUB_COUNTY" ? scope.subCountyId :
      scope.level === "WARD" ? scope.wardId :
      scope.level === "SCHOOL" ? scope.schoolId : "",
    );
    const parameter = "$" + (startParameter + values.length - 1);
    if (entity === "COUNTY") {
      if (scope.level === "COUNTY") clauses.push(alias + ".id = " + parameter);
      if (scope.level === "SUB_COUNTY") clauses.push(alias + ".id IN (SELECT county_id FROM geo.sub_counties WHERE id = " + parameter + ")");
      if (scope.level === "WARD") clauses.push(alias + ".id IN (SELECT sc.county_id FROM geo.wards w JOIN geo.sub_counties sc ON sc.id = w.sub_county_id WHERE w.id = " + parameter + ")");
      if (scope.level === "SCHOOL") clauses.push(alias + ".id IN (SELECT county_id FROM registry.schools WHERE id = " + parameter + ")");
    } else if (entity === "SUB_COUNTY") {
      if (scope.level === "COUNTY") clauses.push(alias + ".county_id = " + parameter);
      if (scope.level === "SUB_COUNTY") clauses.push(alias + ".id = " + parameter);
      if (scope.level === "WARD") clauses.push(alias + ".id IN (SELECT sub_county_id FROM geo.wards WHERE id = " + parameter + ")");
      if (scope.level === "SCHOOL") clauses.push(alias + ".id IN (SELECT sub_county_id FROM registry.schools WHERE id = " + parameter + ")");
    } else {
      if (scope.level === "COUNTY") clauses.push(alias + ".sub_county_id IN (SELECT id FROM geo.sub_counties WHERE county_id = " + parameter + ")");
      if (scope.level === "SUB_COUNTY") clauses.push(alias + ".sub_county_id = " + parameter);
      if (scope.level === "WARD") clauses.push(alias + ".id = " + parameter);
      if (scope.level === "SCHOOL") clauses.push(alias + ".id IN (SELECT ward_id FROM registry.schools WHERE id = " + parameter + ")");
    }
    if (!clauses.length && values.length) values.pop();
  }
  return { sql: clauses.length ? "(" + clauses.join(" OR ") + ")" : "FALSE", values };
}

export function canManageSchoolLocation(
  scopes: readonly GeographyScope[],
  location: { countyId: string; subCountyId: string; wardId: string },
): boolean {
  return scopes.some((scope) =>
    scope.level === "NATIONAL" ||
    (scope.level === "COUNTY" && scope.countyId === location.countyId) ||
    (scope.level === "SUB_COUNTY" && scope.subCountyId === location.subCountyId) ||
    (scope.level === "WARD" && scope.wardId === location.wardId),
  );
}
