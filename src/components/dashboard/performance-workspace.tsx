"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { sessionFetch } from "@/lib/session-fetch";

type Row = Record<string, unknown>;
type ListResponse = { items?: unknown[]; total?: number };
type AttendanceRow = {
  schoolName: string;
  attendanceDate: string;
  gradeCode: string;
  streamCode: string;
  enrolledCount: number;
  presentCount: number;
};
type Metric = { value: string; detail: string; href: string };
type DashboardState = {
  loading: boolean;
  attendance: Metric;
  enrollment: Metric;
  finance: Metric;
  attendanceRows: AttendanceRow[];
  academicNote: string;
};

const emptyMetric = (href: string): Metric => ({ value: "—", detail: "Loading recent reports…", href });

function asRow(value: unknown): Row {
  return typeof value === "object" && value !== null ? value as Row : {};
}

function numeric(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function items(body: unknown): Row[] {
  const payload = asRow(body) as ListResponse;
  return Array.isArray(payload.items) ? payload.items.map(asRow) : [];
}

function count(body: unknown, rows: Row[]): number {
  const payload = asRow(body) as ListResponse;
  return typeof payload.total === "number" ? payload.total : rows.length;
}

function percent(value: number): string {
  return `${new Intl.NumberFormat("en-KE", { maximumFractionDigits: 1 }).format(value)}%`;
}

async function load(path: string, signal: AbortSignal): Promise<{ response: Response; body: unknown }> {
  const response = await sessionFetch(`${path}?page=1&pageSize=100`, { cache: "no-store", signal });
  const body: unknown = await response.json().catch(() => null);
  return { response, body };
}

export function PerformanceWorkspace() {
  const [state, setState] = useState<DashboardState>({
    loading: true,
    attendance: emptyMetric("/attendance"),
    enrollment: emptyMetric("/students"),
    finance: emptyMetric("/finance"),
    attendanceRows: [],
    academicNote: "Loading available performance indicators…",
  });

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const [attendanceResult, enrollmentResult, financeResult] = await Promise.all([
          load("/api/v1/admin/attendance/students", controller.signal),
          load("/api/v1/admin/enrollment/snapshots", controller.signal),
          load("/api/v1/admin/finance/summaries", controller.signal),
        ]);
        if (controller.signal.aborted) return;

        const attendanceRows = items(attendanceResult.body);
        const enrollmentRows = items(enrollmentResult.body);
        const financeRows = items(financeResult.body);

        const attendance = !attendanceResult.response.ok
          ? { value: attendanceResult.response.status === 403 ? "Restricted" : "Unavailable", detail: "Attendance indicators could not be read for this account.", href: "/attendance" }
          : (() => {
              const enrolled = attendanceRows.reduce((sum, row) => sum + numeric(row.enrolledCount), 0);
              const present = attendanceRows.reduce((sum, row) => sum + numeric(row.presentCount), 0);
              return {
                value: enrolled > 0 ? percent((present / enrolled) * 100) : "No data",
                detail: `${new Intl.NumberFormat("en-KE").format(count(attendanceResult.body, attendanceRows))} student attendance reports in the latest 100 records`,
                href: "/attendance",
              };
            })();

        const enrollment = !enrollmentResult.response.ok
          ? { value: enrollmentResult.response.status === 403 ? "Restricted" : "Unavailable", detail: "Enrollment indicators could not be read for this account.", href: "/students" }
          : (() => {
              const latestBySchool = new Map<string, Row>();
              for (const row of enrollmentRows) {
                const schoolId = String(row.schoolId ?? row.schoolName ?? "unknown");
                const existing = latestBySchool.get(schoolId);
                if (!existing || String(row.asOfDate ?? "") > String(existing.asOfDate ?? "")) latestBySchool.set(schoolId, row);
              }
              const latest = [...latestBySchool.values()];
              const knownTotals = latest.filter((row) => row.totalEnrolledCount !== null && row.totalEnrolledCount !== undefined);
              const totalLearners = knownTotals.reduce((sum, row) => sum + numeric(row.totalEnrolledCount), 0);
              return {
                value: knownTotals.length ? new Intl.NumberFormat("en-KE").format(totalLearners) : "Suppressed",
                detail: `${latest.length} schools represented by the latest ${new Intl.NumberFormat("en-KE").format(count(enrollmentResult.body, enrollmentRows))} enrollment snapshots`,
                href: "/students",
              };
            })();

        const finance = !financeResult.response.ok
          ? { value: financeResult.response.status === 403 ? "Restricted" : "Unavailable", detail: "Finance indicators could not be read for this account.", href: "/finance" }
          : (() => {
              const expected = financeRows.reduce((sum, row) => sum + numeric(row.expectedAmount), 0);
              const collected = financeRows.reduce((sum, row) => sum + numeric(row.confirmedCollectionsAmount), 0);
              return {
                value: expected > 0 ? percent((collected / expected) * 100) : "No data",
                detail: `${new Intl.NumberFormat("en-KE").format(count(financeResult.body, financeRows))} reported finance periods in the latest 100 records`,
                href: "/finance",
              };
            })();

        setState({
          loading: false,
          attendance,
          enrollment,
          finance,
          attendanceRows: attendanceRows.slice(0, 12).map((row) => ({
            schoolName: String(row.schoolName ?? "—"),
            attendanceDate: String(row.attendanceDate ?? ""),
            gradeCode: String(row.gradeCode ?? "—"),
            streamCode: String(row.streamCode ?? ""),
            enrolledCount: numeric(row.enrolledCount),
            presentCount: numeric(row.presentCount),
          })),
          academicNote: "EduCBE currently sends aggregate enrollment, attendance, staff, and finance data. Exam scores and CBC learning-outcome results are not yet part of the EduMonitor integration.",
        });
      } catch {
        if (controller.signal.aborted) return;
        setState((current) => ({
          ...current,
          loading: false,
          attendance: { ...current.attendance, value: "Unavailable", detail: "The reporting service could not be reached." },
          enrollment: { ...current.enrollment, value: "Unavailable", detail: "The reporting service could not be reached." },
          finance: { ...current.finance, value: "Unavailable", detail: "The reporting service could not be reached." },
          academicNote: "Performance indicators could not be loaded. Refresh this page to try again.",
        }));
      }
    }
    void refresh();
    return () => controller.abort();
  }, []);

  const metrics = [
    { label: "Student attendance", metric: state.attendance },
    { label: "Learner enrollment", metric: state.enrollment },
    { label: "Fee collection", metric: state.finance },
  ];

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">SCHOOL PERFORMANCE</p>
          <h1>Performance</h1>
          <p className="workspace-description">Review current participation, enrollment, and finance indicators from integrated schools in your assigned geographic scope.</p>
        </div>
      </div>
      <section className="metric-grid" aria-label="School performance indicators" aria-busy={state.loading}>
        {metrics.map(({ label, metric }) => (
          <Link className="metric-card" href={metric.href} key={label}>
            <span className="metric-label">{label}</span>
            <strong>{state.loading ? "…" : metric.value}</strong>
            <span className="metric-description">{metric.detail}</span>
            <span className="metric-link">Open dataset <span aria-hidden="true">→</span></span>
          </Link>
        ))}
      </section>
      <p className="workspace-footnote">Attendance is weighted by reported enrolled counts. Enrollment totals use each school’s latest visible snapshot; finance collection rates combine the visible reported periods. Counts may be suppressed when disclosure could identify small learner groups.</p>

      <section className="registry-card" aria-labelledby="performance-attendance-heading">
        <div className="registry-card-heading">
          <div>
            <h2 id="performance-attendance-heading">Recent attendance indicators</h2>
            <p>Daily aggregate student attendance; no learner identities are displayed.</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="registry-table module-table">
            <thead><tr><th scope="col">School</th><th scope="col">Date</th><th scope="col">Grade / stream</th><th scope="col">Present</th><th scope="col">Enrolled</th><th scope="col">Rate</th></tr></thead>
            <tbody>
              {state.loading ? <tr><td className="empty-table-cell" colSpan={6}>Loading performance records…</td></tr> : state.attendanceRows.length === 0 ? <tr><td className="empty-table-cell" colSpan={6}>No attendance records are available in your assigned scope.</td></tr> : state.attendanceRows.map((row, index) => {
                const rate = row.enrolledCount > 0 ? percent((row.presentCount / row.enrolledCount) * 100) : "—";
                const date = new Date(row.attendanceDate);
                return <tr key={`${row.schoolName}-${row.attendanceDate}-${row.gradeCode}-${index}`}>
                  <td>{row.schoolName}</td>
                  <td>{Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en-KE", { dateStyle: "medium" }).format(date)}</td>
                  <td>{row.gradeCode}{row.streamCode ? ` / ${row.streamCode}` : ""}</td>
                  <td>{new Intl.NumberFormat("en-KE").format(row.presentCount)}</td>
                  <td>{new Intl.NumberFormat("en-KE").format(row.enrolledCount)}</td>
                  <td>{rate}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>
      <p className="workspace-footnote">{state.academicNote}</p>
    </main>
  );
}
