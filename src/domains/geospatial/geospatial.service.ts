import { NotFoundException } from "../../shared/http/errors";
import type { GovernmentPrincipal } from "../../shared/auth/index";
import { schoolRecordScopeFilter } from "../../shared/auth/index";
import {
  CountyModel,
  EnrollmentSnapshotModel,
  FinanceSummaryModel,
  SchoolModel,
  SchoolIntegrationModel,
  SubCountyModel,
  WardModel,
  geographyScopeMongoFilter,
} from "../../shared/database/index";
import type { GeoSchoolQuery } from "../../shared/contracts/index";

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
  levels: string[];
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

function integrationScopeMongoFilter(scopes: GovernmentPrincipal["geographyScopes"]): Record<string, unknown> {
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

function numeric(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function amountString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value.toFixed(2) : "0.00";
  if (value && typeof value === "object" && "toString" in value && typeof value.toString === "function") {
    return value.toString();
  }
  return "0.00";
}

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

  async summary(level: "COUNTY" | "SUB_COUNTY" | "WARD", id: string, actor: GovernmentPrincipal) {
    const geoScope = await geographyScopeMongoFilter(level, actor.geographyScopes);
    const row = level === "COUNTY"
      ? await CountyModel.findOne(combine([geoScope, { _id: id, isActive: true }])).lean().exec()
      : level === "SUB_COUNTY"
        ? await SubCountyModel.findOne(combine([geoScope, { _id: id, isActive: true }])).lean().exec()
        : await WardModel.findOne(combine([geoScope, { _id: id, isActive: true }])).lean().exec();
    if (!row) throw new NotFoundException("Geography record was not found or is outside the actor's assigned scope.");

    const geo = record(row);
    const ancestors: Array<{ id: string; code: string; name: string; level: "COUNTY" | "SUB_COUNTY" }> = [];
    if (level === "SUB_COUNTY") {
      const parent = await CountyModel.findOne({ _id: String(geo.parentId), isActive: true }).select("_id code name").lean().exec();
      if (parent) ancestors.push({ id: String(parent._id), code: String(parent.code), name: String(parent.name), level: "COUNTY" });
    } else if (level === "WARD") {
      const subCounty = await SubCountyModel.findOne({ _id: String(geo.parentId), isActive: true }).select("_id code name parentId").lean().exec();
      if (subCounty) {
        ancestors.push({ id: String(subCounty._id), code: String(subCounty.code), name: String(subCounty.name), level: "SUB_COUNTY" });
        const county = await CountyModel.findOne({ _id: String(subCounty.parentId), isActive: true }).select("_id code name").lean().exec();
        if (county) ancestors.unshift({ id: String(county._id), code: String(county.code), name: String(county.name), level: "COUNTY" });
      }
    }

    const canReadSchools = actor.permissions.includes("schools.read");
    const canReadEnrollment = actor.permissions.includes("enrollment.read");
    const canReadFinance = actor.permissions.includes("finance.summary.read");
    const areaField = level === "COUNTY" ? "countyId" : level === "SUB_COUNTY" ? "subCountyId" : "wardId";
    const schoolFilter = combine([
      schoolRecordScopeFilter(actor.geographyScopes),
      { [areaField]: id, status: "ACTIVE", approvalStatus: "APPROVED" },
    ]);

    let schoolIds: string[] = [];
    if (canReadSchools || canReadEnrollment || canReadFinance) {
      const integrationFilter = combine([
        integrationScopeMongoFilter(actor.geographyScopes),
        { [`schoolScope.${areaField}`]: id, status: "ACTIVE", schoolStatus: "ACTIVE", approvalStatus: "APPROVED" },
      ]);
      const [directSchoolIds, linkedSchoolIds] = await Promise.all([
        SchoolModel.distinct("_id", schoolFilter).exec(),
        SchoolIntegrationModel.distinct("schoolId", integrationFilter).exec(),
      ]);
      const activeLinkedSchoolIds = linkedSchoolIds.length
        ? await SchoolModel.distinct("_id", {
            _id: { $in: linkedSchoolIds.map(String) }, status: "ACTIVE", approvalStatus: "APPROVED",
          }).exec()
        : [];
      schoolIds = [...new Set([...directSchoolIds, ...activeLinkedSchoolIds].map(String))];
    }

    let schoolStatistics: {
      total: number;
      byInstructionMode: Record<string, number>;
      byLevel: Record<string, number>;
    } | null = null;
    if (canReadSchools) {
      const facetRows = await SchoolModel.aggregate([
        { $match: { _id: { $in: schoolIds } } },
        { $facet: {
          total: [{ $count: "count" }],
          modes: [{ $group: { _id: { $ifNull: ["$instructionMode", "NOT_RECORDED"] }, count: { $sum: 1 } } }],
          levels: [
            { $project: { levels: { $cond: [
              { $isArray: "$levels" },
              { $cond: [
                { $gt: [{ $size: "$levels" }, 0] },
                "$levels",
                { $cond: [{ $ne: ["$level", null] }, ["$level"], []] },
              ] },
              { $cond: [{ $ne: ["$level", null] }, ["$level"], []] },
            ] } } },
            { $unwind: "$levels" },
            { $group: { _id: "$levels", count: { $sum: 1 } } },
          ],
        } },
      ]).exec();
      const facets = record(facetRows[0]);
      const modes = Array.isArray(facets.modes) ? facets.modes.map(record) : [];
      const levels = Array.isArray(facets.levels) ? facets.levels.map(record) : [];
      const modeCounts: Record<string, number> = { DAY: 0, BOARDING: 0, MIXED: 0, NOT_RECORDED: 0 };
      for (const mode of modes) modeCounts[String(mode._id)] = numeric(mode.count);
      const levelCounts: Record<string, number> = {
        EARLY_CHILDHOOD: 0, PRIMARY: 0, JUNIOR_SECONDARY: 0, SENIOR_SECONDARY: 0, TVET: 0, OTHER: 0,
      };
      for (const item of levels) levelCounts[String(item._id)] = numeric(item.count);
      const totalRows = Array.isArray(facets.total) ? facets.total.map(record) : [];
      schoolStatistics = { total: numeric(totalRows[0]?.count), byInstructionMode: modeCounts, byLevel: levelCounts };
    }

    let studentStatistics: {
      totalEnrolled: number;
      reportingSchools: number;
      suppressedSchools: number;
      learnersByLevel: Record<string, { totalEnrolled: number; reportingSchools: number }>;
    } | null = null;
    if (canReadEnrollment && schoolIds.length) {
      const snapshots = await EnrollmentSnapshotModel.aggregate([
        { $match: { schoolId: { $in: schoolIds } } },
        { $sort: { asOfDate: -1, createdAt: -1, _id: -1 } },
        { $group: { _id: "$schoolId", total: { $first: "$totalEnrolledCount" }, grades: { $first: "$grades" } } },
      ]).exec();
      const levelKeys = ["EARLY_CHILDHOOD", "PRIMARY", "JUNIOR_SECONDARY", "SENIOR_SECONDARY", "TVET", "OTHER", "UNCLASSIFIED"];
      const learnersByLevel: Record<string, { totalEnrolled: number; reportingSchools: number }> = Object.fromEntries(
        levelKeys.map((key) => [key, { totalEnrolled: 0, reportingSchools: 0 }]),
      );
      let totalEnrolled = 0;
      let suppressedSchools = 0;
      for (const rawSnapshot of snapshots) {
        const snapshot = record(rawSnapshot);
        if (typeof snapshot.total === "number") totalEnrolled += snapshot.total;
        else suppressedSchools += 1;
        const grades = Array.isArray(snapshot.grades) ? snapshot.grades.map(record) : [];
        const fullyClassified = grades.length > 0 && grades.every((grade) =>
          typeof grade.schoolLevel === "string" && levelKeys.includes(grade.schoolLevel) &&
          grade.schoolLevel !== "UNCLASSIFIED" && typeof grade.enrolledCount === "number" && grade.isSuppressed !== true,
        );
        if (fullyClassified) {
          const perLevel = new Map<string, number>();
          for (const grade of grades) {
            const key = String(grade.schoolLevel);
            perLevel.set(key, (perLevel.get(key) ?? 0) + numeric(grade.enrolledCount));
          }
          for (const [key, count] of perLevel) {
            learnersByLevel[key]!.totalEnrolled += count;
            learnersByLevel[key]!.reportingSchools += 1;
          }
        } else if (typeof snapshot.total === "number") {
          learnersByLevel.UNCLASSIFIED!.totalEnrolled += snapshot.total;
          learnersByLevel.UNCLASSIFIED!.reportingSchools += 1;
        }
      }
      studentStatistics = {
        totalEnrolled,
        reportingSchools: snapshots.length,
        suppressedSchools,
        learnersByLevel,
      };
    } else if (canReadEnrollment) {
      const learnersByLevel = Object.fromEntries(
        ["EARLY_CHILDHOOD", "PRIMARY", "JUNIOR_SECONDARY", "SENIOR_SECONDARY", "TVET", "OTHER", "UNCLASSIFIED"]
          .map((key) => [key, { totalEnrolled: 0, reportingSchools: 0 }]),
      );
      studentStatistics = { totalEnrolled: 0, reportingSchools: 0, suppressedSchools: 0, learnersByLevel };
    }

    let feeAnalytics: Array<{
      currency: string;
      schoolsReporting: number;
      periodEnd: string | null;
      expectedAmount: string;
      confirmedCollectionsAmount: string;
      outstandingAmount: string;
      collectionRate: number | null;
    }> | null = null;
    if (canReadFinance && schoolIds.length) {
      const summaries = await FinanceSummaryModel.aggregate([
        { $match: { schoolId: { $in: schoolIds } } },
        { $sort: { periodEnd: -1, reportedAt: -1, _id: -1 } },
        { $group: {
          _id: "$schoolId", currency: { $first: "$currency" }, periodEnd: { $first: "$periodEnd" },
          expectedAmount: { $first: "$expectedAmount" },
          confirmedCollectionsAmount: { $first: "$confirmedCollectionsAmount" },
          outstandingAmount: { $first: "$outstandingAmount" },
        } },
        { $group: {
          _id: "$currency", schoolsReporting: { $sum: 1 }, periodEnd: { $max: "$periodEnd" },
          expectedAmount: { $sum: { $ifNull: ["$expectedAmount", 0] } },
          confirmedCollectionsAmount: { $sum: { $ifNull: ["$confirmedCollectionsAmount", 0] } },
          outstandingAmount: { $sum: { $ifNull: ["$outstandingAmount", 0] } },
        } },
        { $sort: { _id: 1 } },
      ]).exec();
      feeAnalytics = summaries.map((rawSummary) => {
        const summary = record(rawSummary);
        const expected = numeric(amountString(summary.expectedAmount));
        const collected = numeric(amountString(summary.confirmedCollectionsAmount));
        return {
          currency: String(summary._id ?? "KES"),
          schoolsReporting: numeric(summary.schoolsReporting),
          periodEnd: summary.periodEnd instanceof Date ? summary.periodEnd.toISOString() : summary.periodEnd ? String(summary.periodEnd) : null,
          expectedAmount: amountString(summary.expectedAmount),
          confirmedCollectionsAmount: amountString(summary.confirmedCollectionsAmount),
          outstandingAmount: amountString(summary.outstandingAmount),
          collectionRate: expected > 0 ? Number(((collected / expected) * 100).toFixed(1)) : null,
        };
      });
    } else if (canReadFinance) {
      feeAnalytics = [];
    }

    return {
      id: String(geo._id),
      code: String(geo.code),
      name: String(geo.name),
      level,
      parentId: typeof geo.parentId === "string" ? geo.parentId : null,
      ancestors,
      schoolStatistics,
      studentStatistics,
      feeAnalytics,
    };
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
          levels: Array.isArray(school.levels)
            ? school.levels.filter((value): value is string => typeof value === "string")
            : [],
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
