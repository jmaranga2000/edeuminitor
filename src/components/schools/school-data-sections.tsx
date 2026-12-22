"use client";

import { useEffect, useMemo, useState } from "react";
import { sessionFetch } from "@/lib/session-fetch";

type Row = Record<string, unknown>;
type LoadStatus = "loading" | "ready" | "restricted" | "error";
type ListResult = { status: LoadStatus; rows: Row[]; total: number; truncated: boolean; message?: string };
type CountResult = { value: number | null; withheld: boolean };
type GradeRow = { level: string; grade: string; stream: string; enrolled: number | null; active: number | null; withdrawn: number | null };
type StaffRow = { category: string; employment: string; count: number | null };
type Period = "DAY" | "WEEK" | "MONTH" | "TERM";
type Tab = "learners" | "staff" | "performance" | "attendance" | "finance";

const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const levelNames: Record<string, string> = {
  EARLY_CHILDHOOD: "Early childhood / kindergarten",
  PRIMARY: "Primary",
  JUNIOR_SECONDARY: "Junior secondary",
  SENIOR_SECONDARY: "Senior secondary",
  TVET: "TVET",
  OTHER: "Other",
};

function row(value: unknown): Row {
  return typeof value === "object" && value !== null ? value as Row : {};
}

function rowsFrom(value: unknown): Row[] {
  if (Array.isArray(value)) return value.map(row);
  const items = row(value).items;
  return Array.isArray(items) ? items.map(row) : [];
}

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const result = typeof value === "number" ? value : Number(value);
  return Number.isFinite(result) ? result : null;
}

function integerLabel(value: number | null): string {
  return value === null ? "Withheld / unavailable" : new Intl.NumberFormat("en-KE").format(value);
}

function formatDate(value: unknown): string {
  if (typeof value !== "string" || !value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value.slice(0, 10) : new Intl.DateTimeFormat("en-KE", { dateStyle: "medium" }).format(date);
}

function humanize(value: unknown): string {
  return typeof value === "string" && value
    ? value.replace(/_/g, " ").toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    : "Not recorded";
}

function errorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again to view this section.";
  if (status === 403) return "Your account does not have permission to view this section.";
  return "This school data could not be loaded. Refresh the section to try again.";
}

async function loadRows(
  endpoint: string,
  params: URLSearchParams,
  signal: AbortSignal,
  maxPages = 1,
): Promise<ListResult> {
  try {
    const firstParams = new URLSearchParams(params);
    firstParams.set("page", "1");
    firstParams.set("pageSize", String(PAGE_SIZE));
    const firstResponse = await sessionFetch(`${endpoint}?${firstParams.toString()}`, { cache: "no-store", signal });
    const firstBody: unknown = await firstResponse.json().catch(() => null);
    if (!firstResponse.ok) {
      return {
        status: firstResponse.status === 401 || firstResponse.status === 403 ? "restricted" : "error",
        rows: [], total: 0, truncated: false, message: errorMessage(firstResponse.status),
      };
    }
    const firstRows = rowsFrom(firstBody);
    const total = typeof row(firstBody).total === "number" ? row(firstBody).total as number : firstRows.length;
    const pageCount = Math.min(Math.max(1, Math.ceil(total / PAGE_SIZE)), maxPages);
    const rows = [...firstRows];
    if (pageCount > 1) {
      for (let startPage = 2; startPage <= pageCount; startPage += 5) {
        const batch = await Promise.all(Array.from({ length: Math.min(5, pageCount - startPage + 1) }, async (_, index) => {
          const pageParams = new URLSearchParams(params);
          pageParams.set("page", String(startPage + index));
          pageParams.set("pageSize", String(PAGE_SIZE));
          const response = await sessionFetch(`${endpoint}?${pageParams.toString()}`, { cache: "no-store", signal });
          const body: unknown = await response.json().catch(() => null);
          if (!response.ok) throw Object.assign(new Error(errorMessage(response.status)), { status: response.status });
          return rowsFrom(body);
        }));
        rows.push(...batch.flat());
      }
    }
    return { status: "ready", rows, total, truncated: rows.length < total };
  } catch (cause) {
    if (cause instanceof Error && cause.name === "AbortError") throw cause;
    const status = typeof cause === "object" && cause !== null && "status" in cause ? Number(cause.status) : 0;
    return {
      status: status === 401 || status === 403 ? "restricted" : "error",
      rows: [], total: 0, truncated: false,
      message: cause instanceof Error ? cause.message : errorMessage(status),
    };
  }
}

function schoolParams(schoolId: string): URLSearchParams {
  return new URLSearchParams({ schoolId });
}

function sumField(rows: Row[], field: string): CountResult {
  if (rows.length === 0) return { value: null, withheld: false };
  let sum = 0;
  let hasValue = false;
  let withheld = false;
  for (const item of rows) {
    const value = numeric(item[field]);
    if (item.isSuppressed === true || value === null) {
      withheld = true;
      continue;
    }
    sum += value;
    hasValue = true;
  }
  return { value: withheld || !hasValue ? null : sum, withheld };
}

function enrollmentGrades(snapshot: Row | undefined): GradeRow[] {
  const grades = Array.isArray(snapshot?.grades) ? snapshot.grades.map(row) : [];
  const groups = new Map<string, { level: string; grade: string; stream: string; rows: Row[] }>();
  for (const item of grades) {
    const level = typeof item.schoolLevel === "string" ? item.schoolLevel : "OTHER";
    const grade = typeof item.gradeCode === "string" ? item.gradeCode : "Not recorded";
    const stream = typeof item.streamCode === "string" ? item.streamCode : "";
    const key = `${level}\u0000${grade}\u0000${stream}`;
    const group = groups.get(key) ?? { level, grade, stream, rows: [] };
    group.rows.push(item);
    groups.set(key, group);
  }
  const order = ["EARLY_CHILDHOOD", "PRIMARY", "JUNIOR_SECONDARY", "SENIOR_SECONDARY", "TVET", "OTHER"];
  return [...groups.values()].map((group) => {
    const enrolled = sumField(group.rows, "enrolledCount");
    const active = sumField(group.rows, "activeCount");
    const withdrawn = sumField(group.rows, "withdrawnCount");
    return {
      level: group.level,
      grade: group.grade,
      stream: group.stream,
      enrolled: enrolled.value,
      active: enrolled.withheld ? null : active.value,
      withdrawn: enrolled.withheld ? null : withdrawn.value,
    };
  }).sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || a.grade.localeCompare(b.grade, "en"));
}

function staffBreakdown(snapshot: Row | undefined, categories: Row[]): { rows: StaffRow[]; total: number | null; teachers: number | null; hasTeacherCategory: boolean } {
  const source = Array.isArray(snapshot?.categories) ? snapshot.categories.map(row) : [];
  const categoryNames = new Map(categories.map((category) => [String(category._id ?? category.code ?? ""), String(category.name ?? "")]));
  const groups = new Map<string, { category: string; employment: string; rows: Row[] }>();
  for (const item of source) {
    const code = typeof item.categoryCode === "string" ? item.categoryCode : "Not recorded";
    const employment = typeof item.employmentStatus === "string" ? item.employmentStatus : "OTHER";
    const key = `${code}\u0000${employment}`;
    const group = groups.get(key) ?? { category: categoryNames.get(code) || humanize(code), employment, rows: [] };
    group.rows.push(item);
    groups.set(key, group);
  }
  const details = [...groups.values()].map((group) => ({
    category: group.category,
    employment: group.employment,
    rows: group.rows,
  }));
  const allRows = details.flatMap((detail) => detail.rows);
  const teacherDetails = details.filter((detail) => /teacher|teaching|instructor|tutor/i.test(detail.category));
  return {
    rows: details.map((detail) => ({ category: detail.category, employment: humanize(detail.employment), count: sumField(detail.rows, "staffCount").value })),
    total: sumField(allRows, "staffCount").value,
    teachers: teacherDetails.length ? sumField(teacherDetails.flatMap((detail) => detail.rows), "staffCount").value : null,
    hasTeacherCategory: teacherDetails.length > 0,
  };
}

function kenyaToday(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function attendanceBounds(period: Period, referenceDate: string, termStart: string, termEnd: string): { from: string; to: string } | null {
  if (period === "TERM") return termStart && termEnd && termStart <= termEnd ? { from: termStart, to: termEnd } : null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(referenceDate)) return null;
  const date = new Date(`${referenceDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (period === "DAY") return { from: referenceDate, to: referenceDate };
  if (period === "MONTH") {
    const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
    return { from: dateOnly(first), to: dateOnly(last) };
  }
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { from: dateOnly(monday), to: dateOnly(sunday) };
}

function formatMoney(value: unknown, currency: unknown): string {
  const amount = numeric(value);
  const code = typeof currency === "string" && /^[A-Z]{3}$/.test(currency) ? currency : "KES";
  if (amount === null) return "—";
  try {
    return new Intl.NumberFormat("en-KE", { style: "currency", currency: code, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${code} ${new Intl.NumberFormat("en-KE", { maximumFractionDigits: 2 }).format(amount)}`;
  }
}

function attendanceDate(value: unknown): string {
  if (value instanceof Date) return dateOnly(value);
  if (typeof value === "string") return value.slice(0, 10);
  return "";
}

function ListNotice({ result, empty }: { result: ListResult; empty: string }) {
  if (result.status === "loading") return <p className="school-data-message" role="status">Loading school data…</p>;
  if (result.status === "restricted" || result.status === "error") return <p className="school-data-message" role="status">{result.message}</p>;
  if (result.rows.length === 0) return <p className="school-data-message">{result.message ?? empty}</p>;
  return null;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string | undefined }) {
  return <article className="metric-card school-data-stat"><span className="metric-label">{label}</span><strong>{value}</strong>{note ? <span className="metric-description">{note}</span> : null}</article>;
}

function metricValue(result: ListResult, readyValue: string): string {
  if (result.status === "ready") return readyValue;
  if (result.status === "restricted") return "Restricted";
  if (result.status === "error") return "Unavailable";
  return "Loading…";
}

export function SchoolDataSections({ schoolId }: { schoolId: string }) {
  const [activeTab, setActiveTab] = useState<Tab>("learners");
  const [referenceDate, setReferenceDate] = useState(kenyaToday);
  const [period, setPeriod] = useState<Period>("MONTH");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [attendance, setAttendance] = useState<ListResult>({ status: "loading", rows: [], total: 0, truncated: false });
  const [data, setData] = useState({
    enrollment: { status: "loading", rows: [], total: 0, truncated: false } as ListResult,
    staff: { status: "loading", rows: [], total: 0, truncated: false } as ListResult,
    categories: [] as Row[],
    categoriesStatus: "loading" as LoadStatus,
    finance: { status: "loading", rows: [], total: 0, truncated: false } as ListResult,
    feeStructures: { status: "loading", rows: [], total: 0, truncated: false } as ListResult,
    transactions: { status: "loading", rows: [], total: 0, truncated: false } as ListResult,
  });

  const bounds = useMemo(() => attendanceBounds(period, referenceDate, termStart, termEnd), [period, referenceDate, termStart, termEnd]);

  useEffect(() => {
    const controller = new AbortController();
    async function load(): Promise<void> {
      const params = schoolParams(schoolId);
      const [enrollment, staff, categoriesResult, finance, feeStructures, transactions] = await Promise.all([
        loadRows("/api/v1/admin/enrollment/snapshots", params, controller.signal),
        loadRows("/api/v1/admin/staff/snapshots", params, controller.signal),
        loadRows("/api/v1/admin/staff/categories", new URLSearchParams(), controller.signal),
        loadRows("/api/v1/admin/finance/summaries", params, controller.signal, 5),
        loadRows("/api/v1/admin/finance/fee-structures", params, controller.signal, 5),
        loadRows("/api/v1/admin/finance/transactions", params, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setData({
        enrollment,
        staff,
        categories: categoriesResult.status === "ready" ? categoriesResult.rows : [],
        categoriesStatus: categoriesResult.status,
        finance,
        feeStructures,
        transactions,
      });
    }
    void load().catch(() => {
      if (!controller.signal.aborted) {
        const failed: ListResult = { status: "error", rows: [], total: 0, truncated: false, message: "School data could not be loaded." };
        setData((current) => ({ ...current, enrollment: failed, staff: failed, finance: failed, feeStructures: failed, transactions: failed }));
      }
    });
    return () => controller.abort();
  }, [schoolId]);

  useEffect(() => {
    const controller = new AbortController();
    async function load(): Promise<void> {
      if (!bounds) {
        setAttendance({ status: "ready", rows: [], total: 0, truncated: false, message: "Select valid start and end dates for the term." });
        return;
      }
      setAttendance({ status: "loading", rows: [], total: 0, truncated: false });
      const params = schoolParams(schoolId);
      params.set("from", bounds.from);
      params.set("to", bounds.to);
      const result = await loadRows("/api/v1/admin/attendance/students", params, controller.signal, MAX_PAGES);
      if (!controller.signal.aborted) setAttendance(result);
    }
    void load().catch((cause: unknown) => {
      if (cause instanceof Error && cause.name === "AbortError") return;
      if (!controller.signal.aborted) {
        setAttendance({ status: "error", rows: [], total: 0, truncated: false, message: "Attendance data could not be loaded." });
      }
    });
    return () => controller.abort();
  }, [schoolId, bounds]);

  const enrollmentSnapshot = data.enrollment.rows[0];
  const gradeRows = enrollmentGrades(enrollmentSnapshot);
  const enrollmentTotalRaw = numeric(enrollmentSnapshot?.totalEnrolledCount);
  const enrollmentHasSuppression = gradeRows.some((grade) => grade.enrolled === null);
  const enrollmentTotal = enrollmentTotalRaw ?? (!gradeRows.length || enrollmentHasSuppression ? null : gradeRows.reduce((sum, grade) => sum + (grade.enrolled ?? 0), 0));
  const staffSnapshot = data.staff.rows[0];
  const staffSummary = staffBreakdown(staffSnapshot, data.categories);
  const attendancePresent = attendance.rows.reduce((sum, item) => sum + (numeric(item.presentCount) ?? 0), 0);
  const attendanceEnrolled = attendance.rows.reduce((sum, item) => sum + (numeric(item.enrolledCount) ?? 0), 0);
  const attendanceRate = attendanceEnrolled > 0 ? (attendancePresent / attendanceEnrolled) * 100 : null;
  const latestFinance = data.finance.rows[0];
  const financeExpected = numeric(latestFinance?.expectedAmount);
  const financeCollected = numeric(latestFinance?.confirmedCollectionsAmount);
  const collectionRate = financeExpected !== null && financeExpected > 0 && financeCollected !== null ? (financeCollected / financeExpected) * 100 : null;
  const attendanceRows = attendance.rows.slice(0, 100);
  const tabs: Array<{ key: Tab; label: string }> = [
    { key: "learners", label: "Learners" },
    { key: "staff", label: "Staff" },
    { key: "performance", label: "Performance" },
    { key: "attendance", label: "Attendance" },
    { key: "finance", label: "Finance" },
  ];

  return (
    <section className="school-data-sections" aria-label="School data sections">
      <nav className="school-data-tabs" aria-label="School information">
        {tabs.map((tab) => <button key={tab.key} type="button" className={activeTab === tab.key ? "school-data-tab is-active" : "school-data-tab"} aria-pressed={activeTab === tab.key} onClick={() => setActiveTab(tab.key)}>{tab.label}</button>)}
      </nav>

      {activeTab === "learners" ? <section className="registry-card school-data-panel" aria-labelledby="school-learners-heading">
        <div className="registry-card-heading"><div><h2 id="school-learners-heading">Learners by grade</h2><p>{enrollmentSnapshot ? `Latest enrollment snapshot: ${formatDate(enrollmentSnapshot.asOfDate)}` : "Latest aggregate learner snapshot from EduCBE."}</p></div></div>
        <ListNotice result={data.enrollment} empty="No enrollment snapshots have been received for this school." />
        {data.enrollment.status === "ready" && enrollmentSnapshot ? <>
          <div className="school-data-stats"><Stat label="Total enrolled learners" value={integerLabel(enrollmentTotal)} /></div>
          <div className="table-scroll"><table className="registry-table module-table school-data-table">
            <thead><tr><th scope="col">School level</th><th scope="col">Grade</th><th scope="col">Stream</th><th scope="col">Enrolled learners</th><th scope="col">Active learners</th><th scope="col">Withdrawn</th></tr></thead>
            <tbody>{gradeRows.length ? gradeRows.map((grade) => <tr key={`${grade.level}-${grade.grade}-${grade.stream}`}><td>{levelNames[grade.level] ?? humanize(grade.level)}</td><td>{humanize(grade.grade)}</td><td>{grade.stream || "All streams"}</td><td>{integerLabel(grade.enrolled)}</td><td>{integerLabel(grade.active)}</td><td>{integerLabel(grade.withdrawn)}</td></tr>) : <tr><td className="empty-table-cell" colSpan={6}>No grade breakdown was included in the latest snapshot.</td></tr>}</tbody>
          </table></div>
          <p className="school-data-footnote">EduMonitor receives aggregate enrollment snapshots from EduCBE. Individual learner names and records are not stored in this dataset. Small counts marked withheld remain protected.</p>
        </> : null}
      </section> : null}

      {activeTab === "staff" ? <section className="registry-card school-data-panel" aria-labelledby="school-staff-heading">
        <div className="registry-card-heading"><div><h2 id="school-staff-heading">Teachers and staff</h2><p>{staffSnapshot ? `Latest staff snapshot: ${formatDate(staffSnapshot.asOfDate)}` : "Latest aggregate staff snapshot from EduCBE."}</p></div></div>
        <ListNotice result={data.staff} empty="No staff snapshots have been received for this school." />
        {data.staff.status === "ready" && staffSnapshot ? <>
          <div className="school-data-stats">
            <Stat label="Total staff" value={integerLabel(staffSummary.total)} />
            <Stat label="Teachers" value={staffSummary.hasTeacherCategory ? integerLabel(staffSummary.teachers) : "Not classified"} note={staffSummary.hasTeacherCategory ? undefined : "No teaching category was identified in the source categories."} />
          </div>
          {data.categoriesStatus === "restricted" ? <p className="school-data-footnote">Staff category names are hidden for this account; counts are grouped by source category code.</p> : null}
          <div className="table-scroll"><table className="registry-table module-table school-data-table">
            <thead><tr><th scope="col">Staff category</th><th scope="col">Employment status</th><th scope="col">Staff count</th></tr></thead>
            <tbody>{staffSummary.rows.length ? staffSummary.rows.map((item, index) => <tr key={`${item.category}-${item.employment}-${index}`}><td>{item.category}</td><td>{item.employment}</td><td>{integerLabel(item.count)}</td></tr>) : <tr><td className="empty-table-cell" colSpan={3}>No category breakdown was included in the latest snapshot.</td></tr>}</tbody>
          </table></div>
          <p className="school-data-footnote">Staff figures are aggregate counts from the most recent EduCBE staff snapshot; individual staff records are not included in this feed.</p>
        </> : null}
      </section> : null}

      {activeTab === "performance" ? <section className="registry-card school-data-panel" aria-labelledby="school-performance-heading">
        <div className="registry-card-heading"><div><h2 id="school-performance-heading">School performance indicators</h2><p>Current indicators from available learner, attendance and finance reports.</p></div></div>
        <div className="school-data-stats">
          <Stat label="Learners enrolled" value={metricValue(data.enrollment, integerLabel(enrollmentTotal))} note={enrollmentSnapshot ? `Snapshot ${formatDate(enrollmentSnapshot.asOfDate)}` : undefined} />
          <Stat label="Attendance in selected period" value={metricValue(attendance, attendanceRate === null ? "No data" : `${attendanceRate.toFixed(1)}%`)} note={bounds ? `${bounds.from} to ${bounds.to}${attendance.truncated ? " · partial data" : ""}` : "Select a valid term range"} />
          <Stat label="Teachers" value={metricValue(data.staff, staffSummary.hasTeacherCategory ? integerLabel(staffSummary.teachers) : "Not classified")} />
          <Stat label="Fee collection rate" value={metricValue(data.finance, collectionRate === null ? "No data" : `${collectionRate.toFixed(1)}%`)} note={latestFinance ? `Latest period ending ${formatDate(latestFinance.periodEnd)}` : undefined} />
        </div>
        <p className="school-data-footnote">Exam and assessment scores are not available because the current EduCBE integration does not send assessment results to EduMonitor. Attendance and fee indicators use the latest reports currently available.</p>
      </section> : null}

      {activeTab === "attendance" ? <section className="registry-card school-data-panel" aria-labelledby="school-attendance-heading">
        <div className="registry-card-heading"><div><h2 id="school-attendance-heading">Student attendance</h2><p>Daily grade-level attendance reports. Choose a day, week, month, or the school term date range.</p></div></div>
        <div className="school-attendance-filters">
          <label>Period<select value={period} onChange={(event) => setPeriod(event.target.value as Period)}><option value="DAY">Day</option><option value="WEEK">Week</option><option value="MONTH">Month</option><option value="TERM">Term date range</option></select></label>
          {period === "TERM" ? <>
            <label>Term starts<input type="date" value={termStart} onChange={(event) => setTermStart(event.target.value)} /></label>
            <label>Term ends<input type="date" value={termEnd} onChange={(event) => setTermEnd(event.target.value)} /></label>
          </> : period === "MONTH" ? <label>Month<input type="month" value={referenceDate.slice(0, 7)} onChange={(event) => setReferenceDate(event.target.value ? `${event.target.value}-01` : kenyaToday())} /></label> : <label>{period === "WEEK" ? "Week containing" : "Attendance date"}<input type="date" value={referenceDate} onChange={(event) => setReferenceDate(event.target.value)} /></label>}
          {bounds ? <p className="school-attendance-range">Showing {bounds.from} to {bounds.to}</p> : <p className="school-attendance-range">Choose valid start and end dates for this term.</p>}
        </div>
        {attendance.status === "ready" ? <div className="school-data-stats">
          <Stat label="Attendance rate" value={attendanceRate === null ? "No data" : `${attendanceRate.toFixed(1)}%`} note={`${new Intl.NumberFormat("en-KE").format(attendancePresent)} present out of ${new Intl.NumberFormat("en-KE").format(attendanceEnrolled)} reported enrolments`} />
          <Stat label="Daily grade reports" value={new Intl.NumberFormat("en-KE").format(attendance.total)} note="Aggregate reports in this selected date range" />
        </div> : null}
        <ListNotice result={attendance} empty="No attendance reports were received for this school and date range." />
        {attendance.status === "ready" && attendance.rows.length ? <>
          {attendance.truncated ? <p className="school-data-footnote">The API returned {new Intl.NumberFormat("en-KE").format(attendance.rows.length)} reports for calculations; older rows may be omitted because this period exceeds the display limit.</p> : null}
          <div className="table-scroll"><table className="registry-table module-table school-data-table">
            <thead><tr><th scope="col">Date</th><th scope="col">Grade / stream</th><th scope="col">Present</th><th scope="col">Absent</th><th scope="col">Late</th><th scope="col">Enrolled</th><th scope="col">Attendance rate</th></tr></thead>
            <tbody>{attendanceRows.map((item, index) => {
              const present = numeric(item.presentCount);
              const enrolled = numeric(item.enrolledCount);
              const rate = present !== null && enrolled !== null && enrolled > 0 ? `${((present / enrolled) * 100).toFixed(1)}%` : "—";
              const grade = typeof item.gradeCode === "string" ? item.gradeCode : "Not recorded";
              const stream = typeof item.streamCode === "string" && item.streamCode ? ` / ${item.streamCode}` : "";
              return <tr key={`${attendanceDate(item.attendanceDate)}-${grade}-${stream}-${index}`}><td>{formatDate(attendanceDate(item.attendanceDate))}</td><td>{humanize(grade)}{stream}</td><td>{integerLabel(present)}</td><td>{integerLabel(numeric(item.absentCount))}</td><td>{integerLabel(numeric(item.lateCount))}</td><td>{integerLabel(enrolled)}</td><td>{rate}</td></tr>;
            })}</tbody>
          </table></div>
          {attendance.total > attendanceRows.length ? <p className="school-data-footnote">Showing the latest {attendanceRows.length} reports of {new Intl.NumberFormat("en-KE").format(attendance.total)}. Period totals above use all loaded reports.</p> : null}
        </> : null}
      </section> : null}

      {activeTab === "finance" ? <section className="registry-card school-data-panel" aria-labelledby="school-finance-heading">
        <div className="registry-card-heading"><div><h2 id="school-finance-heading">School finances</h2><p>Reported fee collection summaries and fee schedules for this school.</p></div></div>
        <ListNotice result={data.finance} empty="No finance summaries have been received for this school." />
        {data.finance.status === "ready" && data.finance.rows.length ? <>
          <div className="school-data-stats">
            <Stat label="Expected fees" value={formatMoney(latestFinance?.expectedAmount, latestFinance?.currency)} />
            <Stat label="Confirmed collections" value={formatMoney(latestFinance?.confirmedCollectionsAmount, latestFinance?.currency)} />
            <Stat label="Outstanding" value={formatMoney(latestFinance?.outstandingAmount, latestFinance?.currency)} />
            <Stat label="Collection rate" value={collectionRate === null ? "—" : `${collectionRate.toFixed(1)}%`} note={latestFinance ? `Period ${formatDate(latestFinance.periodStart)} – ${formatDate(latestFinance.periodEnd)}` : undefined} />
          </div>
          <div className="table-scroll"><table className="registry-table module-table school-data-table">
            <thead><tr><th scope="col">Period</th><th scope="col">Currency</th><th scope="col">Expected</th><th scope="col">Collected</th><th scope="col">Refunds</th><th scope="col">Reversals</th><th scope="col">Outstanding</th></tr></thead>
            <tbody>{data.finance.rows.map((item, index) => <tr key={`${String(item.periodStart)}-${index}`}><td>{formatDate(item.periodStart)} – {formatDate(item.periodEnd)}</td><td>{String(item.currency ?? "KES")}</td><td>{formatMoney(item.expectedAmount, item.currency)}</td><td>{formatMoney(item.confirmedCollectionsAmount, item.currency)}</td><td>{formatMoney(item.refundsAmount, item.currency)}</td><td>{formatMoney(item.reversalsAmount, item.currency)}</td><td>{formatMoney(item.outstandingAmount, item.currency)}</td></tr>)}</tbody>
          </table></div>
        </> : null}
        <div className="registry-card-heading school-fee-structures-heading"><div><h3>Fee structures</h3><p>School fee plans reported by EduCBE.</p></div></div>
        <ListNotice result={data.feeStructures} empty="No fee structures have been received for this school." />
        {data.feeStructures.status === "ready" && data.feeStructures.rows.length ? <div className="table-scroll"><table className="registry-table module-table school-data-table">
          <thead><tr><th scope="col">Fee structure</th><th scope="col">Code</th><th scope="col">Status</th><th scope="col">Effective dates</th><th scope="col">Items</th></tr></thead>
          <tbody>{data.feeStructures.rows.map((item, index) => <tr key={`${String(item.code ?? item.name ?? "fees")}-${index}`}><td>{String(item.name ?? "Fee structure")}</td><td>{String(item.code ?? "—")}</td><td>{humanize(item.status)}</td><td>{formatDate(item.effectiveFrom)} – {formatDate(item.effectiveTo)}</td><td>{Array.isArray(item.items) ? item.items.length : 0}</td></tr>)}</tbody>
        </table></div> : null}
        <div className="registry-card-heading school-fee-structures-heading"><div><h3>Recent fee transactions</h3><p>Latest payments, charges, refunds and reversals. Student identifiers are not displayed here.</p></div></div>
        <ListNotice result={data.transactions} empty="No fee transactions have been received for this school." />
        {data.transactions.status === "ready" && data.transactions.rows.length ? <div className="table-scroll"><table className="registry-table module-table school-data-table">
          <thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Channel</th><th scope="col">Amount</th><th scope="col">Status</th></tr></thead>
          <tbody>{data.transactions.rows.map((item, index) => <tr key={`${String(item.occurredAt ?? "transaction")}-${index}`}><td>{formatDate(item.occurredAt)}</td><td>{humanize(item.transactionType)}</td><td>{humanize(item.paymentChannel)}</td><td>{formatMoney(item.amount, item.currency)}</td><td>{humanize(item.status)}</td></tr>)}</tbody>
        </table></div> : null}
        {data.transactions.status === "ready" && data.transactions.truncated ? <p className="school-data-footnote">Showing the latest {data.transactions.rows.length} fee transactions of {new Intl.NumberFormat("en-KE").format(data.transactions.total)}.</p> : null}
      </section> : null}
    </section>
  );
}
