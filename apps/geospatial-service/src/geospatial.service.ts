import { Injectable, NotFoundException } from "@nestjs/common";
import { Pool } from "pg";
import {
  geographyScopePredicate,
  schoolScopePredicate,
  type GovernmentPrincipal,
} from "@edumonitor/auth";
import type { GeoSchoolQuery } from "@edumonitor/contracts";

type CountyRow = { id: string; code: string; name: string; geometry: unknown };
type SubCountyRow = { id: string; countyId: string; code: string; name: string; geometry: unknown };
type WardRow = { id: string; subCountyId: string; code: string; name: string; geometry: unknown };
type SchoolPointRow = {
  id: string;
  officialCode: string | null;
  name: string;
  ownership: string;
  level: string;
  instructionMode: string;
  latitude: number;
  longitude: number;
};

@Injectable()
export class GeospatialService {
  constructor(private readonly pool: Pool) {}

  async counties(actor: GovernmentPrincipal): Promise<CountyRow[]> {
    const scope = geographyScopePredicate("COUNTY", "c", actor.geographyScopes);
    const result = await this.pool.query<CountyRow>(
      "SELECT c.id, c.code, c.name, CASE WHEN c.geom IS NULL THEN NULL ELSE ST_AsGeoJSON(c.geom)::jsonb END AS geometry " +
        "FROM geo.counties c WHERE c.is_active AND " + scope.sql + " ORDER BY c.name ASC, c.code ASC",
      scope.values,
    );
    return result.rows;
  }

  async subCounties(countyId: string, actor: GovernmentPrincipal): Promise<SubCountyRow[]> {
    const scope = geographyScopePredicate("SUB_COUNTY", "sc", actor.geographyScopes, 2);
    const result = await this.pool.query<SubCountyRow>(
      "SELECT sc.id, sc.county_id AS \"countyId\", sc.code, sc.name, " +
        "CASE WHEN sc.geom IS NULL THEN NULL ELSE ST_AsGeoJSON(sc.geom)::jsonb END AS geometry " +
        "FROM geo.sub_counties sc WHERE sc.county_id = $1 AND sc.is_active AND " + scope.sql +
        " ORDER BY sc.name ASC, sc.code ASC",
      [countyId, ...scope.values],
    );
    if (result.rowCount === 0) {
      const parentScope = geographyScopePredicate("COUNTY", "c", actor.geographyScopes, 2);
      const exists = await this.pool.query(
        "SELECT 1 FROM geo.counties c WHERE c.id = $1 AND c.is_active AND " + parentScope.sql,
        [countyId, ...parentScope.values],
      );
      if (!exists.rowCount) throw new NotFoundException("County was not found or is outside the actor's geography scope.");
    }
    return result.rows;
  }

  async wards(subCountyId: string, actor: GovernmentPrincipal): Promise<WardRow[]> {
    const scope = geographyScopePredicate("WARD", "w", actor.geographyScopes, 2);
    const result = await this.pool.query<WardRow>(
      "SELECT w.id, w.sub_county_id AS \"subCountyId\", w.code, w.name, " +
        "CASE WHEN w.geom IS NULL THEN NULL ELSE ST_AsGeoJSON(w.geom)::jsonb END AS geometry " +
        "FROM geo.wards w WHERE w.sub_county_id = $1 AND w.is_active AND " + scope.sql +
        " ORDER BY w.name ASC, w.code ASC",
      [subCountyId, ...scope.values],
    );
    if (result.rowCount === 0) {
      const parentScope = geographyScopePredicate("SUB_COUNTY", "sc", actor.geographyScopes, 2);
      const exists = await this.pool.query(
        "SELECT 1 FROM geo.sub_counties sc WHERE sc.id = $1 AND sc.is_active AND " + parentScope.sql,
        [subCountyId, ...parentScope.values],
      );
      if (!exists.rowCount) throw new NotFoundException("Sub-county was not found or is outside the actor's geography scope.");
    }
    return result.rows;
  }

  async schools(query: GeoSchoolQuery, actor: GovernmentPrincipal): Promise<{
    items: SchoolPointRow[];
    nextCursor: string | null;
    limit: number;
  }> {
    const scope = schoolScopePredicate("s", actor.geographyScopes);
    const values: Array<string | number> = [...scope.values];
    const clauses = [
      scope.sql,
      "s.approval_status = 'APPROVED'",
      "s.status = 'ACTIVE'",
      "s.location IS NOT NULL",
      "c.is_active",
      "sc.is_active",
      "w.is_active",
    ];
    const filters: Array<[string | undefined, string]> = [
      [query.countyId, "s.county_id ="],
      [query.subCountyId, "s.sub_county_id ="],
      [query.wardId, "s.ward_id ="],
      [query.ownership, "s.ownership ="],
      [query.level, "s.level ="],
      [query.instructionMode, "s.instruction_mode ="],
    ];
    for (const [value, expression] of filters) {
      if (value !== undefined) {
        values.push(value);
        clauses.push(expression + " $" + values.length);
      }
    }
    if (query.west !== undefined && query.south !== undefined && query.east !== undefined && query.north !== undefined) {
      values.push(query.west, query.south, query.east, query.north);
      const first = values.length - 3;
      clauses.push(
        "ST_Intersects(s.location, ST_SetSRID(ST_MakeEnvelope($" + first + ", $" + (first + 1) +
          ", $" + (first + 2) + ", $" + (first + 3) + ", 4326), 4326)::geography)",
      );
    }
    if (query.cursor) {
      values.push(query.cursor);
      clauses.push("s.id > $" + values.length + "::uuid");
    }
    values.push(query.limit + 1);
    const result = await this.pool.query<SchoolPointRow>(
      "SELECT s.id, s.official_code AS \"officialCode\", s.name, s.ownership, s.level, " +
        "s.instruction_mode AS \"instructionMode\", ST_Y(s.location::geometry) AS latitude, " +
        "ST_X(s.location::geometry) AS longitude " +
        "FROM registry.schools s " +
        "JOIN geo.counties c ON c.id = s.county_id " +
        "JOIN geo.sub_counties sc ON sc.id = s.sub_county_id " +
        "JOIN geo.wards w ON w.id = s.ward_id " +
        "WHERE " + clauses.map((clause) => "(" + clause + ")").join(" AND ") +
        " ORDER BY s.id ASC LIMIT $" + values.length,
      values,
    );
    const hasMore = result.rows.length > query.limit;
    const items = hasMore ? result.rows.slice(0, query.limit) : result.rows;
    return {
      items,
      nextCursor: hasMore ? items.at(-1)?.id ?? null : null,
      limit: query.limit,
    };
  }
}
