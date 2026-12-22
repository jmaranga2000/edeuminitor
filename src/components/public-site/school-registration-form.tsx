"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, MapPin, ShieldCheck } from "lucide-react";

type Place = { id: string; code: string; name: string; parentId?: string };
type GeoLevel = "counties" | "sub-counties" | "wards";
type RegistrationReceipt = { reference: string; status: string; message: string };
const levels = [
  ["EARLY_CHILDHOOD", "Early childhood"], ["PRIMARY", "Primary"], ["JUNIOR_SECONDARY", "Junior secondary"],
  ["SENIOR_SECONDARY", "Senior secondary"], ["TVET", "TVET"], ["OTHER", "Other"],
] as const;

async function getPlaces(level: GeoLevel, parentId?: string): Promise<Place[]> {
  const params = new URLSearchParams({ level });
  if (parentId) params.set("parentId", parentId);
  const response = await fetch(`/api/public/geography?${params}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Geography is unavailable right now.");
  const body = await response.json() as { items?: Place[] };
  return body.items ?? [];
}

export function SchoolRegistrationForm() {
  const [counties, setCounties] = useState<Place[]>([]);
  const [subCounties, setSubCounties] = useState<Place[]>([]);
  const [wards, setWards] = useState<Place[]>([]);
  const [countyId, setCountyId] = useState("");
  const [subCountyId, setSubCountyId] = useState("");
  const [wardId, setWardId] = useState("");
  const [selectedLevels, setSelectedLevels] = useState<string[]>([]);
  const [geoLoading, setGeoLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<RegistrationReceipt | null>(null);

  useEffect(() => {
    let active = true;
    getPlaces("counties").then((items) => { if (active) setCounties(items); })
      .catch(() => { if (active) setError("The geography list did not load. Refresh the page or contact support."); })
      .finally(() => { if (active) setGeoLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setSubCounties([]); setSubCountyId(""); setWards([]); setWardId("");
    if (!countyId) return;
    getPlaces("sub-counties", countyId).then((items) => { if (active) setSubCounties(items); })
      .catch(() => { if (active) setError("Constituencies for this county could not be loaded."); });
    return () => { active = false; };
  }, [countyId]);

  useEffect(() => {
    let active = true;
    setWards([]); setWardId("");
    if (!subCountyId) return;
    getPlaces("wards", subCountyId).then((items) => { if (active) setWards(items); })
      .catch(() => { if (active) setError("Wards for this constituency could not be loaded."); });
    return () => { active = false; };
  }, [subCountyId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setReceipt(null);
    if (selectedLevels.length === 0) { setError("Choose at least one school level."); return; }
    const form = event.currentTarget;
    setSubmitting(true);
    const data = new FormData(form);
    const payload = {
      governmentSchoolCode: String(data.get("governmentSchoolCode") ?? ""),
      schoolName: String(data.get("schoolName") ?? ""),
      ownership: String(data.get("ownership") ?? ""),
      levels: selectedLevels,
      instructionMode: String(data.get("instructionMode") ?? ""),
      countyId, subCountyId, wardId,
      physicalAddress: String(data.get("physicalAddress") ?? ""),
      latitude: Number(data.get("latitude")),
      longitude: Number(data.get("longitude")),
      contactName: String(data.get("contactName") ?? ""),
      contactRole: String(data.get("contactRole") ?? ""),
      contactEmail: String(data.get("contactEmail") ?? ""),
      contactPhone: String(data.get("contactPhone") ?? ""),
      privacyConsent: data.get("privacyConsent") === "on",
      website: String(data.get("website") ?? ""),
    };
    try {
      const response = await fetch("/api/public/school-registration", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      });
      const body = await response.json() as RegistrationReceipt & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "The registration request could not be submitted.");
      setReceipt(body);
      form.reset();
      setSelectedLevels([]); setCountyId(""); setSubCountyId(""); setWardId("");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "The registration request could not be submitted.");
    } finally { setSubmitting(false); }
  }

  function toggleLevel(level: string) {
    setSelectedLevels((current) => current.includes(level) ? current.filter((item) => item !== level) : [...current, level]);
  }

  return (
    <section className="public-form-card">
      {receipt && <div className="public-receipt" role="status"><CheckCircle2 size={25} /><div><strong>Request received</strong><p>{receipt.message}</p><span>Reference: <b>{receipt.reference}</b></span><small>Save this reference for follow-up. School approval and integration activation are handled through the review process.</small></div></div>}
      {error && <div className="public-form-error" role="alert">{error}</div>}
      <form onSubmit={submit} className="public-form">
        <div className="public-form-section"><span>01</span><div><h2>School information</h2><p>Enter the official details used to identify and place the school in the registry.</p></div></div>
        <div className="public-form-grid">
          <label>Government school code<input name="governmentSchoolCode" required maxLength={40} autoComplete="off" placeholder="Official code" /></label>
          <label>School name<input name="schoolName" required minLength={2} maxLength={240} autoComplete="organization" placeholder="Registered school name" /></label>
          <label>Ownership<select name="ownership" required defaultValue=""><option value="" disabled>Select ownership</option><option value="PUBLIC">Public</option><option value="PRIVATE">Private</option><option value="COMMUNITY">Community</option><option value="FAITH_BASED">Faith based</option><option value="OTHER">Other</option></select></label>
          <label>Operating mode<select name="instructionMode" required defaultValue=""><option value="" disabled>Select operating mode</option><option value="DAY">Day</option><option value="BOARDING">Boarding</option><option value="MIXED">Day and boarding</option></select></label>
          <fieldset className="public-level-options"><legend>School levels</legend>{levels.map(([value, label]) => <label key={value}><input type="checkbox" checked={selectedLevels.includes(value)} onChange={() => toggleLevel(value)} />{label}</label>)}</fieldset>
          <label className="public-field-full">Physical address<input name="physicalAddress" required minLength={5} maxLength={1000} placeholder="Street, estate, landmark, or location description" /></label>
        </div>

        <div className="public-form-section"><span>02</span><div><h2>Geography and location</h2><p>Select an active county, constituency and ward. Coordinates must fall within the selected ward.</p></div></div>
        <div className="public-form-grid">
          <label>County<select value={countyId} onChange={(event) => { setError(""); setCountyId(event.target.value); }} required disabled={geoLoading || counties.length === 0}><option value="">{geoLoading ? "Loading counties…" : "Select county"}</option>{counties.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label>
          <label>Constituency<select value={subCountyId} onChange={(event) => setSubCountyId(event.target.value)} required disabled={!countyId || subCounties.length === 0}><option value="">Select constituency</option>{subCounties.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label>
          <label>Ward<select value={wardId} onChange={(event) => setWardId(event.target.value)} required disabled={!subCountyId || wards.length === 0}><option value="">Select ward</option>{wards.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label>
          <div className="public-coordinate-note"><MapPin size={18} /><span>Coordinates are checked against the selected ward boundary before saving.</span></div>
          <label>Latitude<input name="latitude" type="number" inputMode="decimal" step="any" min="-4.9" max="5.1" required placeholder="e.g. -1.2864" /></label>
          <label>Longitude<input name="longitude" type="number" inputMode="decimal" step="any" min="33.8" max="42.2" required placeholder="e.g. 36.8172" /></label>
        </div>

        <div className="public-form-section"><span>03</span><div><h2>Authorized contact</h2><p>Provide details for the person submitting this request on behalf of the school.</p></div></div>
        <div className="public-form-grid">
          <label>Contact name<input name="contactName" required minLength={2} maxLength={160} autoComplete="name" /></label>
          <label>Role<select name="contactRole" required defaultValue=""><option value="" disabled>Select role</option><option value="HEAD_OF_SCHOOL">Head of school</option><option value="SCHOOL_ADMIN">School administrator</option><option value="AUTHORIZED_REPRESENTATIVE">Authorized representative</option><option value="OTHER">Other</option></select></label>
          <label>Email<input name="contactEmail" type="email" required maxLength={320} autoComplete="email" /></label>
          <label>Phone<input name="contactPhone" type="tel" required minLength={7} maxLength={30} autoComplete="tel" /></label>
        </div>
        <label className="public-consent"><input type="checkbox" name="privacyConsent" required /><span>I am authorized to submit this information and consent to its use for school registration review.</span></label>
        <label className="public-honeypot" aria-hidden="true">Leave this field empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
        <div className="public-form-actions"><span><ShieldCheck size={17} /> Submission is rate limited and stored for registry review.</span><button className="public-button public-button-primary" disabled={submitting || geoLoading}>{submitting ? "Submitting…" : "Submit registration"}</button></div>
      </form>
    </section>
  );
}
