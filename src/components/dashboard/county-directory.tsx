"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { sessionFetch } from "@/lib/session-fetch";

type County = { id: string; name: string; code: string };

export function CountyDirectory() {
  const [counties, setCounties] = useState<County[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await sessionFetch("/api/v1/geo/counties", { cache: "no-store", signal: controller.signal });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(response.status === 403 ? "Your account does not have access to county records." : "County records could not be loaded.");
        const rows = Array.isArray(body) ? body : [];
        setCounties(rows.flatMap((value): County[] => {
          if (typeof value !== "object" || value === null) return [];
          const row = value as Record<string, unknown>;
          if (typeof row.id !== "string" || typeof row.name !== "string") return [];
          return [{ id: row.id, name: row.name, code: typeof row.code === "string" ? row.code : "" }];
        }));
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "County records could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">GEOGRAPHY</p>
          <h1>Counties</h1>
          <p className="workspace-description">Open a county to review school, enrollment, and fee indicators, then drill into its sub-counties and wards.</p>
        </div>
        <span className="record-count">{loading ? "Loading counties…" : `${counties.length} counties`}</span>
      </div>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {loading ? <div className="registry-card empty-table-cell">Loading county records…</div> : counties.length === 0 ? (
        <div className="registry-card empty-table-cell"><strong>No counties available</strong><span>{error || "The approved county dataset has not been imported yet."}</span></div>
      ) : (
        <section className="metric-grid" aria-label="Counties">
          {counties.map((county) => (
            <Link className="metric-card county-directory-card" href={`/counties/${encodeURIComponent(county.id)}`} key={county.id}>
              <span className="metric-label">County {county.code ? `· ${county.code}` : ""}</span>
              <strong>{county.name}</strong>
              <span className="metric-description">View county statistics and sub-counties.</span>
              <span className="metric-link">Open county <span aria-hidden="true">→</span></span>
            </Link>
          ))}
        </section>
      )}
    </main>
  );
}
