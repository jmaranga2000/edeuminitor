import { Injectable, NotFoundException } from "@nestjs/common";
import type { GovernmentPrincipal } from "../../shared/auth/index.js";
import { schoolRecordScopeFilter } from "../../shared/auth/index.js";
import {
  CountyModel,
  SchoolModel,
  SubCountyModel,
  WardModel,
  geographyScopeMongoFilter,
} from "../../shared/database/index.js";
import type { GeoSchoolQuery } from "../../shared/contracts/index.js";

type DbRecord = Record<string, unknown>;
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

function record(value: unknown): DbRecord {
  return typeof value === "object" && value !== null ? value as DbRecord : {};
}

function combine(filters: Record<string, unknown>[]): Record<string, unknown> {
  return filters.length === 1 ? filters[0]! : { $and: filters };
}

@Injectable()
export class GeospatialService {
  async counties(actor: GovernmentPrincipal): Promise<CountyRow[]> {
    const scope = await geographyScopeMongoFilter("COUNTY", actor.geographyScopes);
    const rows = await CountyModel.find(combine([scope, { isActive: true }])).sort({ name: 1, code: 1 }).lean().exec();
    return rows.map((raw) => {
      const row = record(raw);
      return { id: String(row._id), code: String(row.code), name: String(row.name), geometry: row.geometry ?? null };
    });
  }

  async subCounties(countyId: string, actor: GovernmentPrincipal): Promise<SubCountyRow[]> {
    const [scope, parentScope] = await Promise.all([
      geographyScopeMongoFilter("SUB_COUNTY", actor.geographyScopes),
      geographyScopeMongoFilter("COUNTY", actor.geographyScopes),
    ]);
    const rows = await SubCountyModel.find(combine([scope, { parentId: countyId, isActive: true }]))
      .sort({ name: 1, code: 1 }).lean().exec();
    if (!rows.length) {
      const parent = await CountyModel.findOne(combine([parentScope, { _id: countyId, isActive: true }])).select("_id").lean().exec();
      if (!parent) throw new NotFoundException("County was not found or is outside the actor's geography scope.");
    }
    return rows.map((raw) => {
      const row = record(raw);
      return { id: String(row._id), countyId: String(row.parentId), code: String(row.code), name: String(row.name), geometry: row.geometry ?? null };
    });
  }

  async wards(subCountyId: string, actor: GovernmentPrincipal): Promise<WardRow[]> {
    const [scope, parentScope] = await Promise.all([
      geographyScopeMongoFilter("WARD", actor.geographyScopes),
      geographyScopeMongoFilter("SUB_COUNTY", actor.geographyScopes),
    ]);
    const rows = await WardModel.find(combine([scope, { parentId: subCountyId, isActive: true }]))
      .sort({ name: 1, code: 1 }).lean().exec();
    if (!rows.length) {
      const parent = await SubCountyModel.findOne(combine([parentScope, { _id: subCountyId, isActive: true }])).select("_id").lean().exec();
      if (!parent) throw new NotFoundException("Sub-county was not found or is outside the actor's geography scope.");
    }
    return rows.map((raw) => {
      const row = record(raw);
      return { id: String(row._id), subCountyId: String(row.parentId), code: String(row.code), name: String(row.name), geometry: row.geometry ?? null };
    });
  }

  async schools(query: GeoSchoolQuery, actor: GovernmentPrincipal): Promise<{
    items: SchoolPointRow[];
    nextCursor: string | null;
    limit: number;
  }> {
    const filters: Record<string, unknown>[] = [
      schoolRecordScopeFilter(actor.geographyScopes),
      { approvalStatus: "APPROVED", status: "ACTIVE", location: { $type: "object" } },
    ];
    for (const key of ["countyId", "subCountyId", "wardId", "ownership", "level", "instructionMode"] as const) {
      const value = query[key];
      if (value !== undefined) filters.push({ [key]: value });
    }
    if (query.west !== undefined && query.south !== undefined && query.east !== undefined && query.north !== undefined) {
      filters.push({ location: { $geoWithin: { $geometry: {
        type: "Polygon",
        coordinates: [[
          [query.west, query.south], [query.east, query.south], [query.east, query.north],
          [query.west, query.north], [query.west, query.south],
        ]],
      } } } });
    }
    if (query.cursor) filters.push({ _id: { $gt: query.cursor } });
    const rows = await SchoolModel.find(combine(filters)).sort({ _id: 1 }).limit(query.limit + 1).lean().exec();
    const hasMore = rows.length > query.limit;
    const page = (hasMore ? rows.slice(0, query.limit) : rows).map(record);

    const countyIds = [...new Set(page.map((school) => String(school.countyId)))];
    const subCountyIds = [...new Set(page.map((school) => String(school.subCountyId)))];
    const wardIds = [...new Set(page.map((school) => String(school.wardId)))];
    const [activeCounties, activeSubCounties, activeWards] = await Promise.all([
      CountyModel.find({ _id: { $in: countyIds }, isActive: true }).distinct("_id").exec(),
      SubCountyModel.find({ _id: { $in: subCountyIds }, isActive: true }).distinct("_id").exec(),
      WardModel.find({ _id: { $in: wardIds }, isActive: true }).distinct("_id").exec(),
    ]);
    const activeCountyIds = new Set(activeCounties.map(String));
    const activeSubCountyIds = new Set(activeSubCounties.map(String));
    const activeWardIds = new Set(activeWards.map(String));
    const items = page.filter((school) => activeCountyIds.has(String(school.countyId)) &&
      activeSubCountyIds.has(String(school.subCountyId)) && activeWardIds.has(String(school.wardId)))
      .flatMap((school): SchoolPointRow[] => {
        const location = record(school.location);
        const coordinates = Array.isArray(location.coordinates) ? location.coordinates : [];
        if (coordinates.length !== 2 || typeof coordinates[0] !== "number" || typeof coordinates[1] !== "number") return [];
        return [{
          id: String(school._id),
          officialCode: typeof school.officialCode === "string" ? school.officialCode : null,
          name: String(school.name),
          ownership: String(school.ownership),
          level: String(school.level),
          instructionMode: String(school.instructionMode),
          longitude: coordinates[0],
          latitude: coordinates[1],
        }];
      });
    return {
      items,
      nextCursor: hasMore ? String(page.at(-1)?._id ?? "") || null : null,
      limit: query.limit,
    };
  }
}
