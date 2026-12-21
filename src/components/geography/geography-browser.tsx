"use client";

import { sessionFetch } from "@/lib/session-fetch";
import { useEffect, useState } from "react";
import { GeographyAreaListSchema, type GeographyArea } from "../../shared/contracts/index";

type LoadState = "loading" | "ready" | "auth" | "error";

export function GeographyBrowser() {
  const [counties, setCounties] = useState<GeographyArea[]>([]);
  const [subCounties, setSubCounties] = useState<Record<string, GeographyArea[]>>({});
  const [wards, setWards] = useState<Record<string, GeographyArea[]>>({});
  const [expandedCounty, setExpandedCounty] = useState<string | null>(null);
  const [expandedSubCounty, setExpandedSubCounty] = useState<string | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    void sessionFetch("/api/v1/geo/counties", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          if (!cancelled) {
            setState("auth");
            setMessage("A signed-in government user with geographic scope is required to browse boundary records.");
          }
          return null;
        }
        const body: unknown = await response.json();
        if (!response.ok) throw new Error("The geography service could not load counties.");
        return GeographyAreaListSchema.parse(body);
      })
      .then((areas) => {
        if (cancelled || !areas) return;
        setCounties(areas);
        setState("ready");
        if (areas.length === 0) setMessage("No reference geography is loaded. A national geography administrator must run the audited import.");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState("error");
        setMessage(error instanceof Error ? error.message : "The geography service is unavailable.");
      });
    return () => { cancelled = true; };
  }, []);

  async function toggleCounty(countyId: string): Promise<void> {
    if (expandedCounty === countyId) {
      setExpandedCounty(null);
      setExpandedSubCounty(null);
      return;
    }
    setExpandedCounty(countyId);
    setExpandedSubCounty(null);
    if (subCounties[countyId]) return;
    try {
      const response = await sessionFetch("/api/v1/geo/counties/" + countyId + "/sub-counties", { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("Constituency data could not be loaded.");
      const body: unknown = await response.json();
      setSubCounties((current) => ({ ...current, [countyId]: GeographyAreaListSchema.parse(body) }));
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : "Constituency data could not be loaded.");
    }
  }

  async function toggleSubCounty(subCountyId: string): Promise<void> {
    if (expandedSubCounty === subCountyId) {
      setExpandedSubCounty(null);
      return;
    }
    setExpandedSubCounty(subCountyId);
    if (wards[subCountyId]) return;
    try {
      const response = await sessionFetch("/api/v1/geo/sub-counties/" + subCountyId + "/wards", { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("Ward data could not be loaded.");
      const body: unknown = await response.json();
      setWards((current) => ({ ...current, [subCountyId]: GeographyAreaListSchema.parse(body) }));
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : "Ward data could not be loaded.");
    }
  }

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div><p className="eyebrow">REFERENCE DATA</p><h1>Geography</h1><p className="workspace-description">Browse the county, constituency, and ward hierarchy used by school registrations.</p></div>
        <span className="status-pill status-neutral">Operator import only</span>
      </header>
      {state === "auth" && <div className="notice notice-neutral" role="status"><strong>Access is protected</strong><span>{message}</span></div>}
      {state === "error" && <div className="notice notice-error" role="alert"><strong>Geography unavailable</strong><span>{message}</span></div>}
      {state === "ready" && counties.length === 0 && <div className="notice notice-neutral" role="status"><strong>Reference dataset not loaded</strong><span>{message}</span></div>}
      <section className="registry-card" aria-label="School location hierarchy">
        <div className="registry-card-heading"><div><h2>School location hierarchy</h2><p>{state === "ready" ? counties.length + " counties visible within your assigned scope" : "Loading authorized reference data…"}</p></div></div>
        {state === "ready" && counties.length > 0 && (
          <div className="geography-tree">
            {counties.map((county) => (
              <article className="geography-node" key={county.id}>
                <button className="geography-node-button" type="button" aria-expanded={expandedCounty === county.id} onClick={() => void toggleCounty(county.id)}>
                  <span className="tree-chevron">{expandedCounty === county.id ? "−" : "+"}</span><span><strong>{county.name}</strong><small>{county.code}</small></span>
                </button>
                {expandedCounty === county.id && (
                  <div className="geography-children">
                    {(subCounties[county.id] ?? []).map((subCounty) => (
                      <div className="geography-node" key={subCounty.id}>
                        <button className="geography-node-button sub-node" type="button" aria-expanded={expandedSubCounty === subCounty.id} onClick={() => void toggleSubCounty(subCounty.id)}>
                          <span className="tree-chevron">{expandedSubCounty === subCounty.id ? "−" : "+"}</span><span><strong>{subCounty.name}</strong><small>{subCounty.code}</small></span>
                        </button>
                        {expandedSubCounty === subCounty.id && (
                          <ul className="ward-list">
                            {(wards[subCounty.id] ?? []).map((ward) => <li key={ward.id}><span>{ward.name}{ward.geometry === null && <small> Boundary unavailable</small>}</span><small>{ward.code}</small></li>)}
                            {wards[subCounty.id]?.length === 0 && <li className="tree-empty">No wards returned for this constituency.</li>}
                          </ul>
                        )}
                      </div>
                    ))}
                    {subCounties[county.id]?.length === 0 && <p className="tree-empty">No constituencies returned for this county.</p>}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        {state === "loading" && <p className="empty-table-cell">Loading authorized geography…</p>}
      </section>
      <p className="workspace-footnote">Boundary imports require a reviewed source licence, approval reference, complete snapshot, and file hashes. No geography values are embedded in this page.</p>
    </main>
  );
}
