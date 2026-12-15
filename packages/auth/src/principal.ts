import { z } from "zod";

const NationalScopeSchema = z.object({ level: z.literal("NATIONAL") }).strict();
const CountyScopeSchema = z.object({ level: z.literal("COUNTY"), countyId: z.string().uuid() }).strict();
const SubCountyScopeSchema = z.object({ level: z.literal("SUB_COUNTY"), subCountyId: z.string().uuid() }).strict();
const WardScopeSchema = z.object({ level: z.literal("WARD"), wardId: z.string().uuid() }).strict();
const SchoolScopeSchema = z.object({ level: z.literal("SCHOOL"), schoolId: z.string().uuid() }).strict();

export const GeographyScopeSchema = z.discriminatedUnion("level", [
  NationalScopeSchema,
  CountyScopeSchema,
  SubCountyScopeSchema,
  WardScopeSchema,
  SchoolScopeSchema,
]);

export const GovernmentPrincipalSchema = z.object({
  userId: z.string().uuid(),
  roleCodes: z.array(z.string().regex(/^[A-Z][A-Z0-9_]*$/)).max(50),
  permissions: z.array(z.string().regex(/^[a-z][a-z0-9_.]*$/)).max(250),
  geographyScopes: z.array(GeographyScopeSchema).max(100),
}).strict();

export type GeographyScope = z.infer<typeof GeographyScopeSchema>;
export type GovernmentPrincipal = z.infer<typeof GovernmentPrincipalSchema>;

export function hasPermission(principal: GovernmentPrincipal, permission: string): boolean {
  return principal.permissions.includes(permission);
}

export function schoolScopeFilter(scopes: readonly GeographyScope[]): Record<string, unknown> {
  if (scopes.some((scope) => scope.level === "NATIONAL")) return {};
  const clauses = scopes.flatMap((scope): Record<string, unknown>[] => {
    if (scope.level === "COUNTY") return [{ "schoolScope.countyId": scope.countyId }];
    if (scope.level === "SUB_COUNTY") return [{ "schoolScope.subCountyId": scope.subCountyId }];
    if (scope.level === "WARD") return [{ "schoolScope.wardId": scope.wardId }];
    if (scope.level === "SCHOOL") return [{ schoolId: scope.schoolId }];
    return [];
  });
  return clauses.length ? { $or: clauses } : { _id: { $exists: false } };
}

export function schoolRecordScopeFilter(scopes: readonly GeographyScope[]): Record<string, unknown> {
  if (scopes.some((scope) => scope.level === "NATIONAL")) return {};
  const clauses = scopes.flatMap((scope): Record<string, unknown>[] => {
    if (scope.level === "COUNTY") return [{ countyId: scope.countyId }];
    if (scope.level === "SUB_COUNTY") return [{ subCountyId: scope.subCountyId }];
    if (scope.level === "WARD") return [{ wardId: scope.wardId }];
    if (scope.level === "SCHOOL") return [{ _id: scope.schoolId }];
    return [];
  });
  return clauses.length ? { $or: clauses } : { _id: { $exists: false } };
}

export function schoolScopePredicate(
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
    const column =
      scope.level === "COUNTY" ? "county_id" :
      scope.level === "SUB_COUNTY" ? "sub_county_id" :
      scope.level === "WARD" ? "ward_id" :
      scope.level === "SCHOOL" ? "id" : null;
    const value =
      scope.level === "COUNTY" ? scope.countyId :
      scope.level === "SUB_COUNTY" ? scope.subCountyId :
      scope.level === "WARD" ? scope.wardId :
      scope.level === "SCHOOL" ? scope.schoolId : null;
    if (column && value) {
      values.push(value);
      clauses.push(alias + "." + column + " = $" + (startParameter + values.length - 1));
    }
  }
  return { sql: clauses.length ? "(" + clauses.join(" OR ") + ")" : "FALSE", values };
}
