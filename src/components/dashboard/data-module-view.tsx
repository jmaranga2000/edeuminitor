"use client";

import { useCallback, useEffect, useState } from "react";
import { sessionFetch } from "@/lib/session-fetch";

export type DataModuleColumn = {
  key: string;
  label: string;
  format?: "date" | "number" | "status" | "list" | "grades";
};

type DataModuleViewProps = {
  title: string;
  description: string;
  endpoint: string;
  columns: DataModuleColumn[];
  paginated?: boolean;
  emptyMessage?: string;
};

type Row = Record<string, unknown>;
type Payload = { items?: unknown[]; total?: number; page?: number; pageSize?: number };

function asRow(value: unknown): Row {
  return typeof value === "object" && value !== null ? value as Row : {};
}

function displayValue(value: unknown, format?: DataModuleColumn["format"]): string {
  if (value === null || value === undefined || value === "") return "—";
  if (format === "date") {
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: String(value).includes("T") ? "short" : undefined }).format(date);
  }
  if (format === "number" && typeof value === "number") return new Intl.NumberFormat("en-KE").format(value);
  if (format === "grades") {
    if (!Array.isArray(value) || value.length === 0) return "No active learners";
    const totals = new Map<string, { count: number; withheld: boolean }>();
    for (const item of value) {
      const grade = asRow(item);
      const code = typeof grade.gradeCode === "string" ? grade.gradeCode : "Unassigned";
      const aggregate = totals.get(code) ?? { count: 0, withheld: false };
      if (grade.isSuppressed === true || typeof grade.enrolledCount !== "number") aggregate.withheld = true;
      else aggregate.count += grade.enrolledCount;
      totals.set(code, aggregate);
    }
    return [...totals.entries()].sort(([left], [right]) => left.localeCompare(right))
      .map(([grade, aggregate]) => `${grade}: ${aggregate.withheld ? "withheld" : new Intl.NumberFormat("en-KE").format(aggregate.count)}`)
      .join(" · ");
  }
  if (format === "list" || Array.isArray(value)) {
    return Array.isArray(value) ? value.map((item) => displayValue(item)).join(", ") || "None" : String(value);
  }
  if (typeof value === "object") {
    const row = asRow(value);
    return typeof row.name === "string" ? row.name : "Details available";
  }
  return String(value);
}

function errorMessage(response: Response, body: unknown): string {
  if (response.status === 401) return "Your session has expired. Sign in again to continue.";
  if (response.status === 403) return "Your account does not have access to this dataset.";
  const row = asRow(body);
  return typeof row.message === "string" ? row.message : "The data could not be loaded. Try again shortly.";
}

export function DataModuleView({
  title,
  description,
  endpoint,
  columns,
  paginated = true,
  emptyMessage = "No records are available for your assigned scope yet.",
}: DataModuleViewProps) {
  const [page, setPage] = useState(1);
  const [refreshToken, setRefreshToken] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(() => setRefreshToken((current) => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      const url = paginated ? `${endpoint}${endpoint.includes("?") ? "&" : "?"}page=${page}&pageSize=25` : endpoint;
      try {
        const response = await sessionFetch(url, { cache: "no-store", signal: controller.signal });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          setError(errorMessage(response, body));
          setRows([]);
          setTotal(0);
          return;
        }
        const payload = asRow(body) as Payload;
        const resultRows = Array.isArray(body) ? body : Array.isArray(payload.items) ? payload.items : [];
        setRows(resultRows.map(asRow));
        setTotal(typeof payload.total === "number" ? payload.total : resultRows.length);
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setError("The data service could not be reached. Try again shortly.");
        setRows([]);
        setTotal(0);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [endpoint, page, paginated, refreshToken]);

  const pageCount = paginated ? Math.max(1, Math.ceil(total / 25)) : 1;

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">EDUMONITOR KENYA</p>
          <h1>{title}</h1>
          <p className="workspace-description">{description}</p>
        </div>
      </div>
      <section className="registry-card" aria-labelledby="module-records-heading">
        <div className="registry-card-heading">
          <div>
            <h2 id="module-records-heading">Records</h2>
            <p>Data is limited to the geographic scope assigned to your account.</p>
          </div>
          <div className="registry-toolbar module-toolbar">
            <span className="record-count">{loading ? "Loading records…" : `${new Intl.NumberFormat("en-KE").format(total)} records`}</span>
            <button className="secondary-button" type="button" onClick={reload} disabled={loading}>Refresh</button>
          </div>
        </div>
        {error && <div className="notice notice-error" role="alert">{error}</div>}
        <div className="table-scroll">
          <table className="registry-table module-table">
            <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
            <tbody>
              {loading ? (
                <tr><td className="empty-table-cell" colSpan={columns.length}>Loading records…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td className="empty-table-cell" colSpan={columns.length}><strong>{error ? "Records unavailable" : "No records yet"}</strong><span>{error || emptyMessage}</span></td></tr>
              ) : rows.map((row, index) => (
                <tr key={String(row.id ?? row._id ?? `${page}-${index}`)}>
                  {columns.map((column) => {
                    const value = displayValue(row[column.key], column.format);
                    return <td key={column.key}>{column.format === "status" && value !== "—" ? <span className={`status-pill status-${value.toLowerCase()}`}>{value.replaceAll("_", " ")}</span> : value}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {paginated && <div className="module-pagination">
          <button className="secondary-button" type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1}>Previous</button>
          <span>Page {page} of {pageCount}</span>
          <button className="secondary-button" type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={loading || page >= pageCount}>Next</button>
        </div>}
      </section>
    </main>
  );
}
