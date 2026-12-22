"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { sessionFetch } from "@/lib/session-fetch";

type Level = "COUNTY" | "SUB_COUNTY" | "WARD";
type Ancestor = { id: string; code: string; name: string; level: "COUNTY" | "SUB_COUNTY" };
type SchoolStatistics = { total: number; byInstructionMode: Record<string, number>; byLevel: Record<string, number> } | null;
type StudentStatistics = {
  totalEnrolled: number;
  reportingSchools: number;
  suppressedSchools: number;
  learnersByLevel: Record<string, { totalEnrolled: number; reportingSchools: number }>;
} | null;
type FeeSummary = {
  currency: string;
  schoolsReporting: number;
  periodEnd: string | null;
  expectedAmount: string;
  confirmedCollectionsAmount: string;
  outstandingAmount: string;
  collectionRate: number | null;
};
type Detail = {
  id: string;
  code: string;
  name: string;
  level: Level;
  parentId: string | null;
  ancestors: Ancestor[];
  schoolStatistics: SchoolStatistics;
  studentStatistics: StudentStatistics;
  feeAnalytics: FeeSummary[] | null;
};
type Child = {
  id: string;
  name: string;
  code?: string;
  officialCode?: string | null;
  level?: string;
  levels?: string[];
  ownership?: string;
  instructionMode?: string;
};

const levelNames: Record<Level, string> = { COUNTY: "County", SUB_COUNTY: "Sub-county", WARD: "Ward" };
const modeNames: Record<string, string> = { DAY: "Day", BOARDING: "Boarding", MIXED: "Day and boarding", NOT_RECORDED: "Not recorded" };
const schoolLevelNames: Record<string, string> = {
  EARLY_CHILDHOOD: "Early childhood / kindergarten",
  PRIMARY: "Primary",
  JUNIOR_SECONDARY: "Junior secondary",
  SENIOR_SECONDARY: "Senior secondary",
  TVET: "TVET",
  OTHER: "Other",
};
const wardSchoolGroups = [
  { key: "PRIMARY", title: "Primary schools" },
  { key: "JUNIOR_SECONDARY", title: "Junior secondary schools" },
  { key: "SENIOR_SECONDARY", title: "Senior secondary schools" },
  { key: "OTHER", title: "Early childhood, TVET and other schools" },
] as const;
const coreSchoolLevels = new Set(["PRIMARY", "JUNIOR_SECONDARY", "SENIOR_SECONDARY"]);

function schoolMatchesGroup(school: Child, groupKey: (typeof wardSchoolGroups)[number]["key"]): boolean {
  const levels = school.levels?.length ? school.levels : school.level ? [school.level] : [];
  if (groupKey === "OTHER") return levels.length === 0 || levels.some((value) => !coreSchoolLevels.has(value));
  return levels.includes(groupKey);
}

function displaySchoolLevels(school: Child): string {
  const levels = school.levels?.length ? school.levels : school.level ? [school.level] : [];
  return levels.map((value) => schoolLevelNames[value] ?? value.replace(/_/g, " ")).join(", ") || "Not recorded";
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

function number(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? "Not available" : new Intl.NumberFormat("en-KE").format(value);
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "—" : new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

function formatMoney(value: string, currency: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return `${value} ${currency}`;
  try {
    return new Intl.NumberFormat("en-KE", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 }).format(amount)}`;
  }
}

function summaryPath(level: Level, id: string): string {
  const base = level === "COUNTY" ? "counties" : level === "SUB_COUNTY" ? "sub-counties" : "wards";
  return `/api/v1/geo/${base}/${encodeURIComponent(id)}/summary`;
}

function childPath(level: Level, id: string): string | null {
  if (level === "COUNTY") return `/api/v1/geo/counties/${encodeURIComponent(id)}/sub-counties`;
  if (level === "SUB_COUNTY") return `/api/v1/geo/sub-counties/${encodeURIComponent(id)}/wards`;
  return `/api/v1/geo/wards/${encodeURIComponent(id)}/schools?limit=500`;
}

function childHref(level: Level, id: string): string {
  if (level === "WARD") return `/schools/${encodeURIComponent(id)}`;
  return level === "COUNTY" ? `/sub-counties/${encodeURIComponent(id)}` : `/wards/${encodeURIComponent(id)}`;
}

export function GeographyDetailWorkspace({ level, id }: { level: Level; id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [childError, setChildError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      setChildError("");
      try {
        const response = await sessionFetch(summaryPath(level, id), { cache: "no-store", signal: controller.signal });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(response.status === 403 ? "Your account cannot view this geography." : "Geography statistics could not be loaded.");
        setDetail(body as Detail);
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Geography statistics could not be loaded.");
        setDetail(null);
        setChildren([]);
        setLoading(false);
        return;
      }

      const endpoint = childPath(level, id);
      if (endpoint) {
        try {
          const response = await sessionFetch(endpoint, { cache: "no-store", signal: controller.signal });
          const childBody: unknown = await response.json().catch(() => null);
          if (!response.ok) throw new Error(response.status === 403 ? "Your account cannot view records at this level." : "Child records could not be loaded.");
          const values = Array.isArray(childBody) ? childBody : Array.isArray(object(childBody).items) ? object(childBody).items as unknown[] : [];
          setChildren(values.flatMap((value): Child[] => {
            const row = object(value);
            if (typeof row.id !== "string" || typeof row.name !== "string") return [];
            return [{
              id: row.id,
              name: row.name,
              ...(typeof row.code === "string" ? { code: row.code } : {}),
              ...(typeof row.officialCode === "string" ? { officialCode: row.officialCode } : {}),
              ...(typeof row.level === "string" ? { level: row.level } : {}),
              ...(Array.isArray(row.levels)
                ? { levels: row.levels.filter((value): value is string => typeof value === "string") }
                : {}),
              ...(typeof row.ownership === "string" ? { ownership: row.ownership } : {}),
              ...(typeof row.instructionMode === "string" ? { instructionMode: row.instructionMode } : {}),
            }];
          }));
        } catch (cause) {
          if (cause instanceof Error && cause.name === "AbortError") return;
          setChildren([]);
          setChildError(cause instanceof Error ? cause.message : "Child records could not be loaded.");
        }
      }
      if (!controller.signal.aborted) setLoading(false);
    }
    void load();
    return () => controller.abort();
  }, [id, level, refresh]);

  const crumbs = [
    { label: "Counties", href: "/counties" },
    ...(detail?.ancestors ?? []).map((ancestor) => ({
      label: ancestor.name,
      href: ancestor.level === "COUNTY" ? `/counties/${encodeURIComponent(ancestor.id)}` : `/sub-counties/${encodeURIComponent(ancestor.id)}`,
    })),
    ...(detail ? [{ label: detail.name, href: "" }] : []),
  ];
  const schoolStats = detail?.schoolStatistics ?? null;
  const firstFee = detail?.feeAnalytics?.[0];
  const unclassifiedLearners = detail?.studentStatistics?.learnersByLevel.UNCLASSIFIED;
  const schoolCount = schoolStats?.total ?? null;
  const studentCount = detail?.studentStatistics?.totalEnrolled ?? null;
  const collectionSummary = detail?.feeAnalytics?.length === 1
    ? formatMoney(detail.feeAnalytics[0]!.confirmedCollectionsAmount, detail.feeAnalytics[0]!.currency)
    : detail?.feeAnalytics && detail.feeAnalytics.length > 1 ? "Multiple currencies" : detail?.feeAnalytics ? "No reports" : "Restricted";
  const mainMetrics = [
    { label: "Active schools", value: schoolStats ? formatNumber(schoolCount) : "Restricted", detail: "Approved and active school registry records" },
    { label: "Reported learners", value: detail?.studentStatistics ? formatNumber(studentCount) : "Restricted", detail: detail?.studentStatistics ? `${formatNumber(detail.studentStatistics.reportingSchools)} reporting schools · ${formatNumber(detail.studentStatistics.suppressedSchools)} suppressed totals` : "Enrollment permission required" },
    { label: "Latest reported collections", value: collectionSummary, detail: firstFee ? `${firstFee.collectionRate === null ? "—" : `${firstFee.collectionRate}%`} of expected across each school’s latest reported period` : detail?.feeAnalytics?.length ? "See the currency breakdown below." : "Finance summary permission required" },
  ];

  return (
    <main className="workspace-page">
      <nav className="workspace-breadcrumbs" aria-label="Geography path">
        {crumbs.map((crumb, index) => <span key={`${crumb.label}-${index}`}>
          {index > 0 && <span aria-hidden="true"> / </span>}
          {crumb.href && index < crumbs.length - 1 ? <Link href={crumb.href}>{crumb.label}</Link> : <strong aria-current="page">{crumb.label}</strong>}
        </span>)}
      </nav>
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">{levelNames[level].toUpperCase()} PROFILE{detail?.code ? ` · ${detail.code}` : ""}</p>
          <h1>{detail?.name ?? (loading ? `Loading ${levelNames[level].toLowerCase()}…` : levelNames[level])}</h1>
          <p className="workspace-description">Statistics are calculated from approved, active schools and the latest available reporting snapshots within this geographic area.</p>
        </div>
        <button className="secondary-button" type="button" onClick={() => setRefresh((value) => value + 1)} disabled={loading}>Refresh</button>
      </div>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {!error && <>
        <section className="metric-grid" aria-label={`${levelNames[level]} summary`} aria-busy={loading}>
          {mainMetrics.map((metric) => <article className="metric-card" key={metric.label}>
            <span className="metric-label">{metric.label}</span>
            <strong>{loading ? "…" : metric.value}</strong>
            <span className="metric-description">{metric.detail}</span>
          </article>)}
        </section>
        <div className="geography-stat-grid">
          <section className="registry-card" aria-labelledby="school-modes-heading">
            <div className="registry-card-heading"><div><h2 id="school-modes-heading">School operating mode</h2><p>Approved active schools in this area.</p></div></div>
            <dl className="geography-stat-list">
              {Object.entries(modeNames).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{loading ? "…" : schoolStats ? formatNumber(schoolStats.byInstructionMode[key] ?? 0) : "Restricted"}</dd></div>)}
            </dl>
          </section>
          <section className="registry-card" aria-labelledby="school-levels-heading">
            <div className="registry-card-heading"><div><h2 id="school-levels-heading">Schools and learners by level</h2><p>School registry totals and learner totals from each school’s latest enrollment snapshot.</p></div></div>
            <dl className="geography-stat-list">
              {Object.entries(schoolLevelNames).map(([key, label]) => {
                const learners = detail?.studentStatistics?.learnersByLevel[key];
                let learnerSummary = "No learner reports";
                if (loading) learnerSummary = "…";
                else if (!detail?.studentStatistics) learnerSummary = "Learner data restricted";
                else if (learners && learners.reportingSchools > 0) learnerSummary = `${formatNumber(learners.totalEnrolled)} learners`;
                return <div key={key}><dt>{label}</dt><dd className="geography-level-values">
                  <span>{loading ? "…" : schoolStats ? `${formatNumber(schoolStats.byLevel[key] ?? 0)} schools` : "School data restricted"}</span>
                  <span>{learnerSummary}</span>
                </dd></div>;
              })}
            </dl>
            {unclassifiedLearners && unclassifiedLearners.reportingSchools > 0 ? <p className="geography-empty">{formatNumber(unclassifiedLearners.totalEnrolled)} learners from {formatNumber(unclassifiedLearners.reportingSchools)} reporting schools are not assigned to a level in their enrollment snapshot. Run a new EduCBE sync to classify grade groups.</p> : null}
          </section>
        </div>
        <section className="registry-card geography-finance-card" aria-labelledby="geography-finance-heading">
          <div className="registry-card-heading"><div><h2 id="geography-finance-heading">Fee analytics</h2><p>Uses the latest reported period from each school to avoid adding the same term repeatedly.</p></div></div>
          {detail?.feeAnalytics === null ? <p className="geography-empty">Finance summary permission is required to view fee analytics.</p> : detail?.feeAnalytics?.length ? <div className="table-scroll">
            <table className="registry-table module-table"><thead><tr><th scope="col">Currency</th><th scope="col">Latest period end</th><th scope="col">Schools reporting</th><th scope="col">Expected</th><th scope="col">Collected</th><th scope="col">Outstanding</th><th scope="col">Collection rate</th></tr></thead>
              <tbody>{detail.feeAnalytics.map((fee) => <tr key={fee.currency}><td>{fee.currency}</td><td>{formatDate(fee.periodEnd)}</td><td>{formatNumber(fee.schoolsReporting)}</td><td>{formatMoney(fee.expectedAmount, fee.currency)}</td><td>{formatMoney(fee.confirmedCollectionsAmount, fee.currency)}</td><td>{formatMoney(fee.outstandingAmount, fee.currency)}</td><td>{fee.collectionRate === null ? "—" : `${fee.collectionRate}%`}</td></tr>)}</tbody>
            </table>
          </div> : <p className="geography-empty">No finance summaries have been received for this area yet.</p>}
        </section>
        <section className="registry-card geography-children-card" aria-labelledby="geography-children-heading">
          <div className="registry-card-heading"><div><h2 id="geography-children-heading">{level === "COUNTY" ? "Sub-counties" : level === "SUB_COUNTY" ? "Wards" : "Schools by level"}</h2><p>{level === "WARD" ? "Approved active schools registered in this ward, grouped by the education levels they offer." : `Open a ${level === "COUNTY" ? "sub-county" : "ward"} to view its statistics and next geographic level.`}</p></div><span className="record-count">{loading ? "Loading…" : `${children.length} ${level === "WARD" ? "schools" : "records"}`}</span></div>
          {childError && <div className="notice notice-error" role="alert">{childError}</div>}
          {level === "WARD" ? <div className="ward-school-levels">
            {wardSchoolGroups.map((group) => {
              const records = children.filter((child) => schoolMatchesGroup(child, group.key));
              if (group.key === "OTHER" && records.length === 0) return null;
              return <section className="ward-school-level-card" key={group.key} aria-labelledby={`ward-school-${group.key.toLowerCase()}-heading`}>
                <div className="registry-card-heading ward-school-level-heading"><div><h3 id={`ward-school-${group.key.toLowerCase()}-heading`}>{group.title}</h3><p>Approved schools: {records.length}</p></div></div>
                <div className="table-scroll"><table className="registry-table module-table ward-school-table">
                  <thead><tr><th scope="col">School</th><th scope="col">Official code</th><th scope="col">Levels offered</th><th scope="col">Ownership</th><th scope="col">Operating mode</th><th scope="col">Details</th></tr></thead>
                  <tbody>{loading ? <tr><td className="empty-table-cell" colSpan={6}>Loading schools…</td></tr> : records.length === 0 ? <tr><td className="empty-table-cell" colSpan={6}><strong>No schools in this level</strong><span>No approved active schools are registered for this level in the ward.</span></td></tr> : records.map((child) => <tr key={child.id}>
                    <td><strong>{child.name}</strong></td>
                    <td>{child.officialCode ?? "—"}</td>
                    <td>{displaySchoolLevels(child)}</td>
                    <td>{child.ownership ? child.ownership.replace(/_/g, " ") : "—"}</td>
                    <td>{child.instructionMode ? modeNames[child.instructionMode] ?? child.instructionMode : "—"}</td>
                    <td><Link className="secondary-button" href={childHref("WARD", child.id)}>View school</Link></td>
                  </tr>)}</tbody>
                </table></div>
              </section>;
            })}
          </div> : <div className="table-scroll"><table className="registry-table module-table">
            <thead><tr><th scope="col">{level === "COUNTY" ? "Sub-county" : "Ward"}</th><th scope="col">Code</th><th scope="col">Details</th></tr></thead>
            <tbody>{loading ? <tr><td className="empty-table-cell" colSpan={3}>Loading records…</td></tr> : children.length === 0 ? <tr><td className="empty-table-cell" colSpan={3}><strong>No records available</strong><span>{childError || "There are no active records at this level yet."}</span></td></tr> : children.map((child) => <tr key={child.id}>
              <td><Link href={childHref(level, child.id)}>{child.name}</Link></td>
              <td>{child.code ?? "—"}</td>
              <td><Link href={childHref(level, child.id)}>View details →</Link></td>
            </tr>)}</tbody>
          </table></div>}
        </section>
        <p className="workspace-footnote">Reported learner totals add each school’s latest available enrollment snapshot. Suppressed school totals are excluded and shown in the learner card. Financial figures use each school’s latest reported period.</p>
      </>}
    </main>
  );
}
