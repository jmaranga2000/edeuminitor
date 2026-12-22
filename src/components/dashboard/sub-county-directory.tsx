"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { sessionFetch } from "@/lib/session-fetch";

type County = { id: string; code: string; name: string };
type SubCounty = { id: string; countyId: string; code: string; name: string };

function places(value: unknown): County[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): County[] => {
    if (typeof item !== "object" || item === null) return [];
    const row = item as Record<string, unknown>;
    return typeof row.id === "string" && typeof row.name === "string"
      ? [{ id: row.id, name: row.name, code: typeof row.code === "string" ? row.code : "" }]
      : [];
  });
}

export function SubCountyDirectory() {
  const [counties, setCounties] = useState<County[]>([]);
  const [subCounties, setSubCounties] = useState<SubCounty[]>([]);
  const [selectedCounty, setSelectedCounty] = useState("");
  const [loadingCounties, setLoadingCounties] = useState(true);
  const [loadingSubCounties, setLoadingSubCounties] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadCounties() {
      setLoadingCounties(true);
      try {
        const response = await sessionFetch("/api/v1/geo/counties", { cache: "no-store", signal: controller.signal });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(response.status === 403 ? "Your account does not have access to geography records." : "County records could not be loaded.");
        const rows = places(body);
        setCounties(rows);
        setSelectedCounty((current) => current || rows[0]?.id || "");
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "County records could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setLoadingCounties(false);
      }
    }
    void loadCounties();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selectedCounty) {
      setSubCounties([]);
      return;
    }
    const controller = new AbortController();
    async function loadSubCounties() {
      setLoadingSubCounties(true);
      setError("");
      try {
        const response = await sessionFetch(`/api/v1/geo/counties/${encodeURIComponent(selectedCounty)}/sub-counties`, { cache: "no-store", signal: controller.signal });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(response.status === 403 ? "Your account does not have access to this county." : "Constituency records could not be loaded.");
        setSubCounties(places(body).map((place) => ({ ...place, countyId: selectedCounty })));
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setSubCounties([]);
        setError(cause instanceof Error ? cause.message : "Constituency records could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setLoadingSubCounties(false);
      }
    }
    void loadSubCounties();
    return () => controller.abort();
  }, [selectedCounty]);

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">GEOGRAPHY</p>
          <h1>Constituencies</h1>
          <p className="workspace-description">Browse the 290 electoral constituencies used in the school location hierarchy, filtered to your assigned scope.</p>
        </div>
      </div>
      <section className="registry-card">
        <div className="registry-card-heading">
          <div><h2>Choose a county</h2><p>Constituencies are loaded for one county at a time.</p></div>
          <span className="record-count">{loadingSubCounties ? "Loading…" : `${subCounties.length} constituencies`}</span>
        </div>
        <div className="sub-county-controls">
          <label htmlFor="county-select">County</label>
          <select id="county-select" className="module-select" value={selectedCounty} onChange={(event) => setSelectedCounty(event.target.value)} disabled={loadingCounties || counties.length === 0}>
            {counties.length === 0 && <option value="">{loadingCounties ? "Loading counties…" : "No counties available"}</option>}
            {counties.map((county) => <option key={county.id} value={county.id}>{county.name}{county.code ? ` (${county.code})` : ""}</option>)}
          </select>
        </div>
        {error && <div className="notice notice-error" role="alert">{error}</div>}
        <div className="table-scroll">
          <table className="registry-table module-table">
            <thead><tr><th scope="col">Constituency</th><th scope="col">Code</th><th scope="col">County</th></tr></thead>
            <tbody>
              {loadingCounties || loadingSubCounties ? <tr><td className="empty-table-cell" colSpan={3}>Loading geographic records…</td></tr>
                : subCounties.length === 0 ? <tr><td className="empty-table-cell" colSpan={3}><strong>No constituencies available</strong><span>{error || "No constituency reference records are loaded for this county yet."}</span></td></tr>
                  : subCounties.map((subCounty) => <tr key={subCounty.id}><td><Link href={`/sub-counties/${encodeURIComponent(subCounty.id)}`}>{subCounty.name}</Link></td><td>{subCounty.code || "—"}</td><td>{counties.find((county) => county.id === selectedCounty)?.name ?? "—"}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
