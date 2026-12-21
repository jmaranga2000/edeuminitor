"use client";

import { sessionFetch } from "@/lib/session-fetch";
import { useToast } from "@/components/ui/toast";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  CreateSchoolSchema,
  UpdateSchoolSchema,
  GeographyAreaListSchema,
  SchoolRegistryPageSchema,
  type GeographyArea,
  type SchoolRegistryRecord,
} from "../../shared/contracts/index";

type Banner = { kind: "auth" | "error"; message: string } | null;
type ListView = "all" | "review";

const EDUCATION_LEVEL_OPTIONS = [
  ["EARLY_CHILDHOOD", "Early childhood"],
  ["PRIMARY", "Primary"],
  ["JUNIOR_SECONDARY", "Junior secondary"],
  ["SENIOR_SECONDARY", "Senior secondary"],
  ["TVET", "TVET"],
  ["OTHER", "Other"],
] as const;

const SCHOOL_FILTER_LEVEL_OPTIONS = [
  ["EARLY_CHILDHOOD", "Early childhood"],
  ["PRIMARY", "Primary"],
  ["JUNIOR_SECONDARY", "Junior secondary"],
  ["SENIOR_SECONDARY", "Senior secondary"],
  ["SECONDARY", "Secondary (any)"],
  ["COMBINED", "Combined levels"],
  ["TVET", "TVET"],
  ["OTHER", "Other"],
] as const;

async function loadGeographyAreas(path: string): Promise<GeographyArea[] | null> {
  const response = await sessionFetch(path, { credentials: "include", cache: "no-store" });
  if (response.status === 401 || response.status === 403) return null;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(responseMessage(body));
  const parsed = GeographyAreaListSchema.safeParse(body);
  if (!parsed.success) throw new Error("The geography API returned an invalid response.");
  return parsed.data;
}

function responseMessage(value: unknown): string {
  if (typeof value === "object" && value !== null && "message" in value) {
    const message = value.message;
    return Array.isArray(message) ? message.join(" ") : String(message);
  }
  return "The request could not be completed.";
}

function shortId(id: string): string {
  return id.slice(0, 8).toUpperCase();
}

function dateLabel(value: string | null): string {
  if (!value) return "Not synced";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function SchoolRegistryScreen() {
  const { toast } = useToast();
  const [records, setRecords] = useState<SchoolRegistryRecord[]>([]);
  const [counties, setCounties] = useState<GeographyArea[]>([]);
  const [subCounties, setSubCounties] = useState<GeographyArea[]>([]);
  const [wards, setWards] = useState<GeographyArea[]>([]);
  const [filterSubCounties, setFilterSubCounties] = useState<GeographyArea[]>([]);
  const [filterWards, setFilterWards] = useState<GeographyArea[]>([]);
  const [countyNames, setCountyNames] = useState<Map<string, string>>(new Map());
  const [geographyError, setGeographyError] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [filterCountyId, setFilterCountyId] = useState("");
  const [filterSubCountyId, setFilterSubCountyId] = useState("");
  const [filterWardId, setFilterWardId] = useState("");
  const [filterOwnership, setFilterOwnership] = useState("");
  const [filterLevel, setFilterLevel] = useState("");
  const [filterInstructionMode, setFilterInstructionMode] = useState("");
  const [filterApprovalStatus, setFilterApprovalStatus] = useState("");
  const [filterOperationalStatus, setFilterOperationalStatus] = useState("");
  const [view, setView] = useState<ListView>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SchoolRegistryRecord | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [levels, setLevels] = useState<string[]>([]);
  const [selectedCounty, setSelectedCounty] = useState("");
  const [selectedSubCounty, setSelectedSubCounty] = useState("");
  const [selectedWard, setSelectedWard] = useState("");
  const [eduCbeKeyPresent, setEduCbeKeyPresent] = useState(false);
  const [formMessage, setFormMessage] = useState("");
  const requestSequence = useRef(0);
  const selectedWardRecord = wards.find((area) => area.id === selectedWard);

  const loadRecords = useCallback(async (cursor?: string) => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setBanner(null);
    const params = new URLSearchParams({ limit: "25" });
    if (search) params.set("search", search);
    if (view === "review") params.set("approvalStatus", "PENDING_REVIEW");
    else if (filterApprovalStatus) params.set("approvalStatus", filterApprovalStatus);
    if (filterOperationalStatus) params.set("operationalStatus", filterOperationalStatus);
    if (filterOwnership) params.set("ownership", filterOwnership);
    if (filterLevel) params.set("level", filterLevel);
    if (filterInstructionMode) params.set("instructionMode", filterInstructionMode);
    if (filterCountyId) params.set("countyId", filterCountyId);
    if (filterSubCountyId) params.set("subCountyId", filterSubCountyId);
    if (filterWardId) params.set("wardId", filterWardId);
    if (cursor) params.set("cursor", cursor);
    try {
      const response = await sessionFetch("/api/v1/admin/schools?" + params.toString(), {
        credentials: "include",
        cache: "no-store",
      });
      if (requestId !== requestSequence.current) return;
      if (response.status === 401 || response.status === 403) {
        setCanManage(false);
        setBanner({ kind: "auth", message: "A signed-in government session with the required geographic scope is needed to view this registry." });
        setRecords([]);
        setNextCursor(null);
        return;
      }
      const body: unknown = await response.json().catch(() => null);
      if (requestId !== requestSequence.current) return;
      if (!response.ok) throw new Error(responseMessage(body));
      const parsed = SchoolRegistryPageSchema.safeParse(body);
      if (!parsed.success) throw new Error("The registry API returned an invalid response.");
      setCanManage(true);
      setRecords((current) => cursor ? [...current, ...parsed.data.items] : parsed.data.items);
      setNextCursor(parsed.data.nextCursor);
    } catch (error: unknown) {
      if (requestId === requestSequence.current) {
        setBanner({ kind: "error", message: error instanceof Error ? error.message : "The registry service is unavailable." });
        setRecords([]);
        setNextCursor(null);
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [
    filterApprovalStatus,
    filterCountyId,
    filterInstructionMode,
    filterLevel,
    filterOperationalStatus,
    filterOwnership,
    filterSubCountyId,
    filterWardId,
    search,
    view,
  ]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    let cancelled = false;
    void loadGeographyAreas("/api/v1/geo/counties")
      .then((areas) => {
        if (!cancelled && areas) {
          setCounties(areas);
          setCountyNames(new Map(areas.map((area) => [area.id, area.name])));
          setGeographyError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setGeographyError(error instanceof Error ? error.message : "County reference data could not be loaded.");
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    setSubCounties([]);
    setWards([]);
    if (!selectedCounty) return;
    let cancelled = false;
    void loadGeographyAreas("/api/v1/geo/counties/" + selectedCounty + "/sub-counties")
      .then((areas) => {
        if (!cancelled && areas) {
          setSubCounties(areas);
          setGeographyError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setGeographyError(error instanceof Error ? error.message : "Constituency reference data could not be loaded.");
      });
    return () => { cancelled = true; };
  }, [selectedCounty]);

  useEffect(() => {
    setWards([]);
    if (!selectedSubCounty) return;
    let cancelled = false;
    void loadGeographyAreas("/api/v1/geo/sub-counties/" + selectedSubCounty + "/wards")
      .then((areas) => {
        if (!cancelled && areas) {
          setWards(areas);
          setGeographyError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setGeographyError(error instanceof Error ? error.message : "Ward reference data could not be loaded.");
      });
    return () => { cancelled = true; };
  }, [selectedSubCounty]);

  useEffect(() => {
    setFilterSubCounties([]);
    setFilterWards([]);
    setFilterSubCountyId("");
    setFilterWardId("");
    if (!filterCountyId) return;
    let cancelled = false;
    void loadGeographyAreas("/api/v1/geo/counties/" + filterCountyId + "/sub-counties")
      .then((areas) => {
        if (!cancelled && areas) {
          setFilterSubCounties(areas);
          setGeographyError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setGeographyError(error instanceof Error ? error.message : "Constituency filters could not be loaded.");
      });
    return () => { cancelled = true; };
  }, [filterCountyId]);

  useEffect(() => {
    setFilterWards([]);
    setFilterWardId("");
    if (!filterSubCountyId) return;
    let cancelled = false;
    void loadGeographyAreas("/api/v1/geo/sub-counties/" + filterSubCountyId + "/wards")
      .then((areas) => {
        if (!cancelled && areas) {
          setFilterWards(areas);
          setGeographyError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setGeographyError(error instanceof Error ? error.message : "Ward filters could not be loaded.");
      });
    return () => { cancelled = true; };
  }, [filterSubCountyId]);

  async function submitSchool(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const wasEditing = Boolean(editingRecord);
    setFormMessage("");
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const latitudeText = String(data.get("latitude") ?? "").trim();
    const longitudeText = String(data.get("longitude") ?? "").trim();
    const registrationNumber = String(data.get("registrationNumber") ?? "").trim();
    const eduCbeApiKey = String(data.get("eduCbeApiKey") ?? "").trim();
    const candidate = {
      name: String(data.get("name") ?? ""),
      officialCode: editingRecord
        ? String(data.get("officialCode") ?? "").trim() || null
        : String(data.get("officialCode") ?? "").trim() || undefined,
      ownership: String(data.get("ownership") ?? ""),
      levels: levels.length ? levels : undefined,
      instructionMode: String(data.get("instructionMode") ?? "") || undefined,
      countyId: String(data.get("countyId") ?? "") || undefined,
      subCountyId: String(data.get("subCountyId") ?? "") || undefined,
      wardId: String(data.get("wardId") ?? "") || undefined,
      physicalAddress: String(data.get("physicalAddress") ?? "") || undefined,
      locality: String(data.get("locality") ?? "").trim() || undefined,
      latitude: latitudeText ? Number(latitudeText) : undefined,
      longitude: longitudeText ? Number(longitudeText) : undefined,
      ...(eduCbeApiKey ? { eduCbeApiKey } : {}),
      identifiers: registrationNumber
        ? [{ issuer: "GOVERNMENT", identifierType: "REGISTRATION_NUMBER", identifierValue: registrationNumber }]
        : editingRecord ? undefined : [],
    };
    const parsed = editingRecord
      ? UpdateSchoolSchema.safeParse(candidate)
      : CreateSchoolSchema.safeParse(candidate);
    if (!parsed.success) {
      setFormMessage(Object.values(parsed.error.flatten().fieldErrors).flat().filter(Boolean).join(" ") || "Check the required fields.");
      return;
    }
    setSaving(true);
    try {
      const response = await sessionFetch(
        editingRecord ? "/api/v1/admin/schools/" + editingRecord.id : "/api/v1/admin/schools",
        {
          method: editingRecord ? "PATCH" : "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(parsed.data),
        },
      );
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseMessage(body));
      formElement.reset();
      setLevels([]);
      setEduCbeKeyPresent(false);
      setSelectedCounty("");
      setSelectedSubCounty("");
      setSelectedWard("");
      setEditingRecord(null);
      setModalOpen(false);
      await loadRecords();
      toast({ tone: "success", title: wasEditing ? "School details saved" : "School draft created", description: wasEditing ? "The registry record has been updated." : eduCbeApiKey ? "The scheduled EduCBE profile sync will complete the draft's address, level, operating mode, and GPS geography." : "Complete the required address, level, operating mode, and in-ward GPS details before submitting for review." });
    } catch (error: unknown) {
      setFormMessage(error instanceof Error ? error.message : "School registration failed.");
    } finally {
      setSaving(false);
    }
  }

  function openEdit(record: SchoolRegistryRecord): void {
    setEditingRecord(record);
    setLevels(record.levels);
    setSelectedCounty(record.countyId ?? "");
    setSelectedSubCounty(record.subCountyId ?? "");
    setSelectedWard(record.wardId ?? "");
    setEduCbeKeyPresent(false);
    setFormMessage("");
    setModalOpen(true);
  }

  async function submitForReview(record: SchoolRegistryRecord): Promise<void> {
    setSubmittingId(record.id);
    setBanner(null);
    try {
      const response = await sessionFetch("/api/v1/admin/schools/" + record.id + "/submit-for-approval", {
        method: "POST",
        credentials: "include",
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseMessage(body));
      await loadRecords();
      toast({ tone: "success", title: "School sent for review", description: "The record is now in the approval queue." });
    } catch (error: unknown) {
      setBanner({
        kind: "error",
        message: error instanceof Error ? error.message : "School could not be submitted for review.",
      });
    } finally {
      setSubmittingId(null);
    }
  }

  async function submitDecision(record: SchoolRegistryRecord, action: "approve" | "reject", form: HTMLFormElement): Promise<void> {
    const data = new FormData(form);
    const reason = String(data.get("reason") ?? "").trim();
    if (reason.length < 10) {
      setBanner({ kind: "error", message: "Enter a review reason of at least 10 characters." });
      return;
    }
    setBanner(null);
    try {
      const response = await sessionFetch("/api/v1/admin/schools/" + record.id + "/" + action, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setBanner({ kind: response.status === 401 || response.status === 403 ? "auth" : "error", message: responseMessage(body) });
        return;
      }
      await loadRecords();
      toast({ tone: "success", title: action === "approve" ? "School approved" : "School returned", description: action === "approve" ? "The approval decision was recorded." : "The rejection decision was recorded." });
    } catch (error: unknown) {
      setBanner({ kind: "error", message: error instanceof Error ? error.message : "The review decision could not be saved." });
    }
  }

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">REGISTRY</p>
          <h1>School registry</h1>
          <p className="workspace-description">Register schools, verify their location, and track approval and integration status.</p>
        </div>
        <button className="primary-button" type="button" disabled={!canManage} onClick={() => { setEditingRecord(null); setLevels([]); setSelectedCounty(""); setSelectedSubCounty(""); setSelectedWard(""); setEduCbeKeyPresent(false); setFormMessage(""); setModalOpen(true); }}>
          Register school
        </button>
      </header>

      <section className="registry-toolbar" aria-label="School registry filters">
        <div className="button-tabs" role="tablist" aria-label="Registry views">
          <button type="button" role="tab" aria-selected={view === "all"} onClick={() => setView("all")}>All schools</button>
          <button type="button" role="tab" aria-selected={view === "review"} onClick={() => setView("review")}>Needs review</button>
        </div>
        <form className="registry-search" onSubmit={(event) => { event.preventDefault(); setSearch(searchDraft.trim()); }}>
          <label className="sr-only" htmlFor="school-search">Search schools</label>
          <input id="school-search" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Search by name or official code" />
          <button className="secondary-button" type="submit">Search</button>
        </form>
      </section>

      <section className="registry-filters" aria-label="Filter schools">
        <label>County<select value={filterCountyId} onChange={(event) => setFilterCountyId(event.target.value)}><option value="">All counties</option>{counties.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label>
        <label>Sub-county<select value={filterSubCountyId} onChange={(event) => setFilterSubCountyId(event.target.value)} disabled={!filterCountyId}><option value="">All sub-counties</option>{filterSubCounties.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label>
        <label>Ward<select value={filterWardId} onChange={(event) => setFilterWardId(event.target.value)} disabled={!filterSubCountyId}><option value="">All wards</option>{filterWards.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label>
        <label>Ownership<select value={filterOwnership} onChange={(event) => setFilterOwnership(event.target.value)}><option value="">All ownership types</option><option value="PUBLIC">Public</option><option value="PRIVATE">Private</option><option value="COMMUNITY">Community</option><option value="FAITH_BASED">Faith based</option><option value="OTHER">Other</option></select></label>
        <label>Education level<select value={filterLevel} onChange={(event) => setFilterLevel(event.target.value)}><option value="">All education levels</option>{SCHOOL_FILTER_LEVEL_OPTIONS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label>Instruction mode<select value={filterInstructionMode} onChange={(event) => setFilterInstructionMode(event.target.value)}><option value="">All instruction modes</option><option value="DAY">Day</option><option value="BOARDING">Boarding</option><option value="MIXED">Day and boarding</option><option value="NOT_RECORDED">Not recorded</option></select></label>
        <label>Approval status<select value={filterApprovalStatus} onChange={(event) => setFilterApprovalStatus(event.target.value)} disabled={view === "review"}><option value="">All approval statuses</option><option value="DRAFT">Draft</option><option value="PENDING_REVIEW">Pending review</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select></label>
        <label>Operational status<select value={filterOperationalStatus} onChange={(event) => setFilterOperationalStatus(event.target.value)}><option value="">All operational statuses</option><option value="PENDING_VERIFICATION">Pending verification</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="CLOSED">Closed</option><option value="ARCHIVED">Archived</option></select></label>
        <button className="secondary-button" type="button" onClick={() => {
          setSearch("");
          setSearchDraft("");
          setFilterCountyId("");
          setFilterSubCountyId("");
          setFilterWardId("");
          setFilterOwnership("");
          setFilterLevel("");
          setFilterInstructionMode("");
          setFilterApprovalStatus("");
          setFilterOperationalStatus("");
          setView("all");
        }}>Clear filters</button>
      </section>

      {banner && (
        <div className={banner.kind === "auth" ? "notice notice-neutral" : "notice notice-error"} role="status">
          <strong>{banner.kind === "auth" ? "Access is protected" : "Registry request failed"}</strong>
          <span>{banner.message}</span>
        </div>
      )}
      {geographyError && <div className="notice notice-error" role="status"><strong>Geography filters unavailable</strong><span>{geographyError}</span></div>}

      <section className="registry-card" aria-label="School records">
        <div className="registry-card-heading">
          <div><h2>{view === "review" ? "Approval queue" : "Registered schools"}</h2><p>School rows are loaded from the protected registry API.</p></div>
          <span className="record-count">{loading ? "Loading…" : records.length + " shown"}</span>
        </div>
        <div className="table-scroll">
          <table className="registry-table">
            <thead><tr><th>School</th><th>Location</th><th>Levels</th><th>Approval</th><th>Integration</th><th>Last sync</th><th>Review</th></tr></thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td><strong>{record.name}</strong><span className="table-subtext">{record.officialCode ?? "No official code"} · {record.ownership.toLowerCase().replaceAll("_", " ")}</span></td>
                  <td><span>{record.countyName ?? (record.countyId ? countyNames.get(record.countyId) ?? "County " + shortId(record.countyId) : "Geography pending")}</span><span className="table-subtext">{record.subCountyName ?? (record.subCountyId ? "Constituency " + shortId(record.subCountyId) : "Constituency pending")} · {record.wardName ?? (record.wardId ? "Ward " + shortId(record.wardId) : "Ward pending")}</span></td>
                  <td>{record.levels.map((level) => level.replaceAll("_", " ")).join(", ") || record.level}</td>
                  <td><span className={"status-pill status-" + record.approvalStatus.toLowerCase()}>{record.approvalStatus.replaceAll("_", " ")}</span>{record.approvalStatus === "REJECTED" && record.lastReviewReason && <span className="table-subtext">Reason: {record.lastReviewReason}</span>}</td>
                  <td><span className="status-pill status-neutral">{record.integrationStatus.replaceAll("_", " ")}</span></td>
                  <td>{dateLabel(record.lastSuccessfulSyncAt)}</td>
                  <td>
                    {["DRAFT", "REJECTED"].includes(record.approvalStatus) && (
                      <div className="registry-row-actions">
                        <button className="secondary-button" type="button" onClick={() => openEdit(record)}>Edit</button>
                        <button className="primary-button" type="button" disabled={submittingId === record.id} onClick={() => void submitForReview(record)}>{submittingId === record.id ? "Submitting…" : "Submit for review"}</button>
                      </div>
                    )}
                    {record.approvalStatus === "PENDING_REVIEW" && (
                      <details className="review-actions">
                        <summary>Review</summary>
                        <form onSubmit={(event) => { event.preventDefault(); void submitDecision(record, "approve", event.currentTarget); }}>
                          <label>Reason<input name="reason" minLength={10} required /></label>
                          <button className="primary-button" type="submit">Approve</button>
                        </form>
                        <form onSubmit={(event) => { event.preventDefault(); void submitDecision(record, "reject", event.currentTarget); }}>
                          <label>Reason<input name="reason" minLength={10} required /></label>
                          <button className="secondary-button" type="submit">Reject</button>
                        </form>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && records.length === 0 && (
                <tr><td colSpan={7} className="empty-table-cell">
                  <strong>{banner?.kind === "auth" ? "Sign in to view school records" : "No school records to show"}</strong>
                  <span>{banner?.kind === "auth" ? "No records are exposed until your verified government session and geographic scope are available." : "The registry has no matching records. No sample schools are inserted."}</span>
                </td></tr>
              )}
              {loading && <tr><td colSpan={7} className="empty-table-cell">Loading the protected registry…</td></tr>}
            </tbody>
          </table>
        </div>
        {nextCursor && <div className="table-footer"><button className="secondary-button" type="button" disabled={loading} onClick={() => void loadRecords(nextCursor)}>Load next page</button></div>}
      </section>

      {modalOpen && (
        <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
          <dialog className="school-dialog" open aria-labelledby="school-dialog-title">
            <form onSubmit={(event) => void submitSchool(event)}>
              <div className="dialog-heading">
                <div><p className="eyebrow">{editingRecord ? "UPDATE REGISTRATION" : "NEW REGISTRATION"}</p><h2 id="school-dialog-title">{editingRecord ? "Edit school registration" : "Register a school"}</h2></div>
                <button className="icon-button" type="button" aria-label="Close registration form" onClick={() => setModalOpen(false)}>×</button>
              </div>
              <p className="dialog-help">{editingRecord ? "Update the rejected or draft record, then submit it for review again. After the scheduled EduCBE profile sync, address, operating mode, level, and an in-ward GPS point are refreshed automatically; the GPS point selects the active county, constituency, and ward." : "Registration creates a draft. With an EduCBE API key, save the school name and ownership; the next scheduled profile sync fills address, operating mode, school level, GPS, and active county, constituency, and ward. Without a key, enter those details here. The draft cannot be submitted until the address and in-ward GPS are verified."}</p>
              <div className="form-grid">
                <label>School name<input name="name" defaultValue={editingRecord?.name ?? ""} required minLength={2} maxLength={240} /></label>
                <label>Government school code<input name="officialCode" defaultValue={editingRecord?.officialCode ?? ""} maxLength={40} /></label>
                <label className="full-span">{editingRecord ? "EduCBE API key (optional: attach or replace)" : "EduCBE API key (optional)"}<input name="eduCbeApiKey" autoComplete="off" spellCheck={false} placeholder="Paste the one-time key from EduCBE Admin Settings" maxLength={128} onChange={(event) => setEduCbeKeyPresent(Boolean(event.target.value.trim()))} /><small>EduMonitor binds this key to the school. While the school is a draft, it is limited to profile sync; other scopes activate after approval. Leave blank to keep the current key.</small></label>
                <label>Registration number<input name="registrationNumber" maxLength={120} />{editingRecord && <small>Leave blank to keep the current identifier.</small>}</label>
                <label>Ownership<select name="ownership" defaultValue={editingRecord?.ownership ?? ""} required><option value="">Choose…</option><option value="PUBLIC">Public</option><option value="PRIVATE">Private</option><option value="COMMUNITY">Community</option><option value="FAITH_BASED">Faith based</option><option value="OTHER">Other</option></select></label>
                <label>Instruction mode<select name="instructionMode" defaultValue={editingRecord?.instructionMode === "NOT_RECORDED" ? "" : editingRecord?.instructionMode ?? ""} required={!eduCbeKeyPresent}><option value="">Choose…</option><option value="DAY">Day</option><option value="BOARDING">Boarding</option><option value="MIXED">Day and boarding</option><option value="NOT_RECORDED">Not recorded yet</option></select>{eduCbeKeyPresent && <small>EduCBE will provide this value in the scheduled profile sync.</small>}</label>
                <fieldset className="level-fieldset"><legend>Education levels</legend>
                  {EDUCATION_LEVEL_OPTIONS.map(([value, label]) => (
                    <label className="checkbox-label" key={value}>
                      <input type="checkbox" checked={levels.includes(value)} onChange={(event) => setLevels((current) => event.target.checked ? [...current, value] : current.filter((item) => item !== value))} />
                      {label}
                    </label>
                  ))}
                </fieldset>
                <label>County<select name="countyId" required={!eduCbeKeyPresent} value={selectedCounty} onChange={(event) => { setSelectedCounty(event.target.value); setSelectedSubCounty(""); setSelectedWard(""); }}><option value="">{eduCbeKeyPresent ? "Filled from EduCBE GPS" : "Choose a county…"}</option>{counties.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label>
                <label>Constituency / sub-county<select name="subCountyId" required={!eduCbeKeyPresent} value={selectedSubCounty} onChange={(event) => { setSelectedSubCounty(event.target.value); setSelectedWard(""); }} disabled={!selectedCounty}><option value="">{eduCbeKeyPresent ? "Filled from EduCBE GPS" : "Choose a constituency…"}</option>{subCounties.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label>
                <label>Ward<select name="wardId" required={!eduCbeKeyPresent} value={selectedWard} onChange={(event) => setSelectedWard(event.target.value)} disabled={!selectedSubCounty}><option value="">{eduCbeKeyPresent ? "Filled from EduCBE GPS" : "Choose a ward…"}</option>{wards.map((area) => <option value={area.id} key={area.id}>{area.name}</option>)}</select></label>
                <label>Locality<input name="locality" defaultValue={editingRecord?.locality ?? ""} maxLength={160} /></label>
                <label className="full-span">Physical address<input name="physicalAddress" defaultValue={editingRecord?.physicalAddress ?? ""} required={!eduCbeKeyPresent} minLength={eduCbeKeyPresent ? undefined : 5} maxLength={1000} />{eduCbeKeyPresent && <small>EduCBE will send the school's address automatically.</small>}</label>
                <label>Latitude<input name="latitude" defaultValue={editingRecord?.latitude ?? ""} type="number" step="any" min="-90" max="90" /></label>
                <label>Longitude<input name="longitude" defaultValue={editingRecord?.longitude ?? ""} type="number" step="any" min="-180" max="180" /></label>
              </div>
              {selectedWardRecord && selectedWardRecord.geometry === null && <div className="notice notice-neutral full-span" role="status"><strong>Ward boundary unavailable</strong><span>This ward is in the location list, but its boundary is not in the current source. You can save a draft; approval must wait until the ward boundary is verified.</span></div>}
              {formMessage && <p className="form-error" role="alert">{formMessage}</p>}
              <div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => setModalOpen(false)}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : editingRecord ? "Save changes" : "Save draft"}</button></div>
            </form>
          </dialog>
        </div>
      )}
    </main>
  );
}
