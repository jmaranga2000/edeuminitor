"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { SchoolRegistryRecordSchema, type SchoolRegistryRecord } from "@/shared/contracts/index";
import { sessionFetch } from "@/lib/session-fetch";
import { SchoolDataSections } from "./school-data-sections";

const levelNames: Record<string, string> = {
  EARLY_CHILDHOOD: "Early childhood / kindergarten",
  PRIMARY: "Primary",
  JUNIOR_SECONDARY: "Junior secondary",
  SENIOR_SECONDARY: "Senior secondary",
  TVET: "TVET",
  OTHER: "Other",
};

function humanize(value: string | null | undefined): string {
  return value ? value.replace(/_/g, " ").toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) : "—";
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" });
}

function DetailField({ label, value }: { label: string; value: ReactNode }) {
  return <div className="school-detail-field"><dt>{label}</dt><dd>{value}</dd></div>;
}

function statusClass(value: string): string {
  return `status-pill status-${value.toLowerCase()}`;
}

export function SchoolDetailWorkspace({ id }: { id: string }) {
  const [school, setSchool] = useState<SchoolRegistryRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load(): Promise<void> {
      setLoading(true);
      setError("");
      try {
        const response = await sessionFetch(`/api/v1/admin/schools/${encodeURIComponent(id)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(response.status === 401
            ? "Your session has expired. Sign in again to view this school."
            : response.status === 403
              ? "Your account cannot view this school."
              : response.status === 404
                ? "This school was not found in your assigned geography."
                : "School details could not be loaded.");
        }
        const parsed = SchoolRegistryRecordSchema.safeParse(body);
        if (!parsed.success) throw new Error("The school profile response was incomplete. Refresh the page or contact an administrator.");
        setSchool(parsed.data);
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setSchool(null);
        setError(cause instanceof Error ? cause.message : "School details could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [id]);

  const levels = school?.levels.length
    ? school.levels.map((level) => levelNames[level] ?? humanize(level)).join(", ")
    : school ? humanize(school.level) : "—";
  const coordinates = school?.latitude !== null && school?.latitude !== undefined && school?.longitude !== null && school?.longitude !== undefined
    ? `${school.latitude.toFixed(6)}, ${school.longitude.toFixed(6)}`
    : "—";
  const mapHref = school?.latitude !== null && school?.latitude !== undefined && school?.longitude !== null && school?.longitude !== undefined
    ? `https://www.google.com/maps/search/?api=1&query=${school.latitude},${school.longitude}`
    : null;

  return (
    <main className="workspace-page school-detail-workspace">
      <nav className="workspace-breadcrumbs" aria-label="School path">
        <Link href="/schools">School registry</Link>{school?.wardId ? <> / <Link href={`/wards/${encodeURIComponent(school.wardId)}`}>{school.wardName ?? "Ward"}</Link></> : null}{school ? ` / ${school.name}` : " / School details"}
      </nav>
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">SCHOOL PROFILE{school?.officialCode ? ` · ${school.officialCode}` : ""}</p>
          <h1>{school?.name ?? (loading ? "Loading school…" : "School details")}</h1>
          <p className="workspace-description">Registry, location, review, education level and integration details for this school.</p>
        </div>
        <Link className="secondary-button" href={school?.wardId ? `/wards/${encodeURIComponent(school.wardId)}` : "/schools"}>
          {school?.wardName ? `Back to ${school.wardName}` : "Back to school registry"}
        </Link>
      </div>

      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      {loading ? <div className="registry-card school-detail-loading" role="status">Loading school profile…</div> : null}
      {!loading && school ? <>
        <div className="school-detail-statuses" aria-label="School status">
          <span className={statusClass(school.operationalStatus)}>{humanize(school.operationalStatus)}</span>
          <span className={statusClass(school.approvalStatus)}>{humanize(school.approvalStatus)}</span>
          <span className={statusClass(school.integrationStatus)}>{humanize(school.integrationStatus)}</span>
        </div>

        <div className="school-detail-grid">
          <section className="registry-card school-detail-card" aria-labelledby="school-identity-heading">
            <div className="registry-card-heading"><div><h2 id="school-identity-heading">School identity</h2><p>Registration and education profile.</p></div></div>
            <dl className="school-detail-fields">
              <DetailField label="Official school code" value={school.officialCode ?? "—"} />
              <DetailField label="Ownership" value={humanize(school.ownership)} />
              <DetailField label="School levels" value={levels} />
              <DetailField label="Primary classification" value={humanize(school.level)} />
              <DetailField label="Operating mode" value={humanize(school.instructionMode)} />
              <DetailField label="Category reference" value={school.categoryId ?? "—"} />
              <DetailField label="Registry record ID" value={school.id} />
              <DetailField label="Registered" value={formatDate(school.registeredAt)} />
            </dl>
          </section>

          <section className="registry-card school-detail-card" aria-labelledby="school-location-heading">
            <div className="registry-card-heading"><div><h2 id="school-location-heading">Location</h2><p>Official geographic assignment and campus address.</p></div></div>
            <dl className="school-detail-fields">
              <DetailField label="County" value={school.countyName ?? "Not assigned"} />
              <DetailField label="Sub-county / constituency" value={school.subCountyName ?? "Not assigned"} />
              <DetailField label="Ward" value={school.wardName ?? "Not assigned"} />
              <DetailField label="Locality" value={school.locality ?? "—"} />
              <DetailField label="Physical address" value={school.physicalAddress ?? "—"} />
              <DetailField label="GPS coordinates" value={mapHref ? <a href={mapHref} target="_blank" rel="noreferrer">{coordinates} · Open map</a> : coordinates} />
            </dl>
          </section>

          <section className="registry-card school-detail-card" aria-labelledby="school-review-heading">
            <div className="registry-card-heading"><div><h2 id="school-review-heading">Registry review</h2><p>Current approval and latest review decision.</p></div></div>
            <dl className="school-detail-fields">
              <DetailField label="Operational status" value={<span className={statusClass(school.operationalStatus)}>{humanize(school.operationalStatus)}</span>} />
              <DetailField label="Approval status" value={<span className={statusClass(school.approvalStatus)}>{humanize(school.approvalStatus)}</span>} />
              <DetailField label="Latest review action" value={humanize(school.lastReviewAction)} />
              <DetailField label="Last reviewed" value={formatDate(school.lastReviewedAt)} />
              <DetailField label="Review reason" value={school.lastReviewReason ?? "No review note recorded."} />
            </dl>
          </section>

          <section className="registry-card school-detail-card" aria-labelledby="school-integration-heading">
            <div className="registry-card-heading"><div><h2 id="school-integration-heading">EduCBE integration</h2><p>Connection status and most recent successful sync.</p></div></div>
            <dl className="school-detail-fields">
              <DetailField label="Integration status" value={<span className={statusClass(school.integrationStatus)}>{humanize(school.integrationStatus)}</span>} />
              <DetailField label="Last successful sync" value={formatDate(school.lastSuccessfulSyncAt)} />
              <DetailField label="Record created" value={formatDate(school.createdAt)} />
              <DetailField label="Last updated" value={formatDate(school.updatedAt)} />
            </dl>
          </section>
        </div>
        <SchoolDataSections schoolId={school.id} />
      </> : null}
    </main>
  );
}
