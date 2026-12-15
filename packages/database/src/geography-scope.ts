import { CountyModel, SchoolModel, SubCountyModel, WardModel } from "./models.js";

type GeographyEntity = "COUNTY" | "SUB_COUNTY" | "WARD";
type GeographyScope =
  | { level: "NATIONAL" }
  | { level: "COUNTY"; countyId: string }
  | { level: "SUB_COUNTY"; subCountyId: string }
  | { level: "WARD"; wardId: string }
  | { level: "SCHOOL"; schoolId: string };

async function ids(model: typeof CountyModel, filter: Record<string, unknown>, field: string): Promise<string[]> {
  const rows = await model.find(filter).select(field).lean().exec();
  return rows.map((row) => {
    const value = (row as unknown as Record<string, unknown>)[field];
    return typeof value === "string" ? value : "";
  }).filter(Boolean);
}

export async function geographyScopeMongoFilter(
  entity: GeographyEntity,
  scopes: readonly GeographyScope[],
): Promise<Record<string, unknown>> {
  if (scopes.some((scope) => scope.level === "NATIONAL")) return {};

  const permitted = new Set<string>();
  for (const scope of scopes) {
    if (entity === "COUNTY") {
      if (scope.level === "COUNTY") permitted.add(scope.countyId);
      else if (scope.level === "SUB_COUNTY") {
        for (const id of await ids(SubCountyModel, { _id: scope.subCountyId }, "parentId")) permitted.add(id);
      } else if (scope.level === "WARD") {
        const subCountyIds = await ids(WardModel, { _id: scope.wardId }, "parentId");
        for (const id of await ids(SubCountyModel, { _id: { $in: subCountyIds } }, "parentId")) permitted.add(id);
      } else if (scope.level === "SCHOOL") {
        for (const id of await ids(SchoolModel, { _id: scope.schoolId }, "countyId")) permitted.add(id);
      }
    } else if (entity === "SUB_COUNTY") {
      if (scope.level === "COUNTY") {
        for (const id of await ids(SubCountyModel, { parentId: scope.countyId }, "_id")) permitted.add(id);
      } else if (scope.level === "SUB_COUNTY") permitted.add(scope.subCountyId);
      else if (scope.level === "WARD") {
        for (const id of await ids(WardModel, { _id: scope.wardId }, "parentId")) permitted.add(id);
      } else if (scope.level === "SCHOOL") {
        for (const id of await ids(SchoolModel, { _id: scope.schoolId }, "subCountyId")) permitted.add(id);
      }
    } else {
      if (scope.level === "COUNTY") {
        const subCountyIds = await ids(SubCountyModel, { parentId: scope.countyId }, "_id");
        for (const id of await ids(WardModel, { parentId: { $in: subCountyIds } }, "_id")) permitted.add(id);
      } else if (scope.level === "SUB_COUNTY") {
        for (const id of await ids(WardModel, { parentId: scope.subCountyId }, "_id")) permitted.add(id);
      } else if (scope.level === "WARD") permitted.add(scope.wardId);
      else if (scope.level === "SCHOOL") {
        for (const id of await ids(SchoolModel, { _id: scope.schoolId }, "wardId")) permitted.add(id);
      }
    }
  }
  return permitted.size ? { _id: { $in: [...permitted] } } : { _id: { $exists: false } };
}
