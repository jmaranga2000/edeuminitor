"use client";

import { useMemo, useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, CircleHelp, FlaskConical, RotateCcw, ShieldCheck } from "lucide-react";
import Link from "next/link";

type EndpointKey = "school-profile" | "attendance" | "enrollment" | "staff-attendance" | "staff" | "fee-structures" | "finance-transactions" | "finance-summaries";
type EndpointDefinition = { key: EndpointKey; name: string; path: string; scope: string; sample: Record<string, unknown> };
type ValidationResult = { valid: boolean; endpoint: string; issues: { path: string; message: string }[] };

const endpoints: EndpointDefinition[] = [
  { key: "school-profile", name: "School profile", path: "/ingestion/school-profile", scope: "school.profile.write", sample: {
    contractVersion: 1, idempotencyKey: "sandbox-school-profile-001", sourceRecordId: "school-profile-001",
    schoolName: "Example School", physicalAddress: "Example Road", locality: "Example locality",
    schoolLevel: "PRIMARY", instructionMode: "DAY", latitude: -1.2864, longitude: 36.8172, reportedAt: "2026-01-15T09:00:00Z",
  } },
  { key: "attendance", name: "Learner attendance", path: "/ingestion/attendance", scope: "attendance.write", sample: {
    contractVersion: 1, idempotencyKey: "sandbox-attendance-001", academicYearId: "AY-2026", attendanceDate: "2026-01-15",
    gradeCode: "GRADE-1", streamCode: "A", enrolledCount: 32, presentCount: 29, absentCount: 2, lateCount: 1, excusedCount: 0, unknownCount: 0,
  } },
  { key: "enrollment", name: "Learner enrolment", path: "/ingestion/enrollment", scope: "enrollment.write", sample: {
    contractVersion: 1, idempotencyKey: "sandbox-enrollment-001", sourceSnapshotId: "snapshot-001", academicYearId: "AY-2026",
    asOfDate: "2026-01-15", totalEnrolledCount: 32,
    grades: [{ gradeCode: "GRADE-1", schoolLevel: "PRIMARY", streamCode: "A", genderCode: "FEMALE", enrolledCount: 32 }],
  } },
  { key: "staff-attendance", name: "Staff attendance", path: "/ingestion/staff-attendance", scope: "staff.write", sample: {
    contractVersion: 1, idempotencyKey: "sandbox-staff-attendance-001", attendanceDate: "2026-01-15", staffCategoryCode: "TEACHER",
    totalCount: 12, presentCount: 11, absentCount: 1, onLeaveCount: 0, unknownCount: 0,
  } },
  { key: "staff", name: "Staff snapshot", path: "/ingestion/staff", scope: "staff.write", sample: {
    contractVersion: 1, idempotencyKey: "sandbox-staff-001", sourceSnapshotId: "staff-snapshot-001", academicYearId: "AY-2026",
    asOfDate: "2026-01-15", categories: [{ categoryCode: "TEACHER", employmentStatus: "PERMANENT", genderCode: "FEMALE", staffCount: 12 }],
  } },
  { key: "fee-structures", name: "Fee structure", path: "/ingestion/fee-structures", scope: "finance.write", sample: {
    contractVersion: 1, idempotencyKey: "sandbox-fees-001", sourceRecordId: "fee-structure-001", academicYearId: "AY-2026",
    code: "TERM-1-2026", name: "Term 1 2026", currency: "KES", status: "ACTIVE", effectiveFrom: "2026-01-05", effectiveTo: null,
    items: [{ itemCode: "TUITION", description: "Tuition", amount: "1000.00", isMandatory: true }],
  } },
  { key: "finance-transactions", name: "Finance transaction", path: "/ingestion/finance/transactions", scope: "finance.transactions.write", sample: {
    contractVersion: 1, idempotencyKey: "sandbox-transaction-001", externalTransactionId: "transaction-001", academicYearId: "AY-2026",
    transactionType: "PAYMENT", paymentChannel: "MPESA", currency: "KES", amount: "2500.00", status: "CONFIRMED", occurredAt: "2026-01-15T09:00:00Z",
  } },
  { key: "finance-summaries", name: "Finance summary", path: "/ingestion/finance/summaries", scope: "finance.write", sample: {
    contractVersion: 1, idempotencyKey: "sandbox-finance-summary-001", sourceRecordId: "finance-summary-001", academicYearId: "AY-2026",
    periodStart: "2026-01-01", periodEnd: "2026-01-31", currency: "KES", expectedAmount: "100000.00",
    confirmedCollectionsAmount: "80000.00", refundsAmount: "0.00", reversalsAmount: "0.00", outstandingAmount: "20000.00", reportedAt: "2026-02-01T09:00:00Z",
  } },
];

function readCsrfCookie(): string | null {
  const item = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("edumonitor_csrf="));
  if (!item) return null;
  try { return decodeURIComponent(item.slice("edumonitor_csrf=".length)); } catch { return null; }
}

export function DeveloperSandbox({ canManageIntegrations }: { canManageIntegrations: boolean }) {
  const [endpointKey, setEndpointKey] = useState<EndpointKey>("enrollment");
  const selected = endpoints.find((endpoint) => endpoint.key === endpointKey) ?? endpoints[2]!;
  const [payload, setPayload] = useState(() => JSON.stringify(selected.sample, null, 2));
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [requestError, setRequestError] = useState("");
  const formattedSize = useMemo(() => new TextEncoder().encode(payload).length, [payload]);

  function changeEndpoint(value: EndpointKey) {
    const next = endpoints.find((endpoint) => endpoint.key === value);
    if (!next) return;
    setEndpointKey(value);
    setPayload(JSON.stringify(next.sample, null, 2));
    setResult(null);
    setRequestError("");
  }

  function loadSample() {
    setPayload(JSON.stringify(selected.sample, null, 2));
    setResult(null);
    setRequestError("");
  }

  async function validatePayload() {
    setPending(true);
    setResult(null);
    setRequestError("");
    let parsedPayload: unknown;
    try { parsedPayload = JSON.parse(payload) as unknown; }
    catch { setRequestError("The editor does not contain valid JSON. Fix the JSON syntax and try again."); setPending(false); return; }
    const csrfToken = readCsrfCookie();
    if (!csrfToken) { setRequestError("Your session security token is missing. Sign in again and retry."); setPending(false); return; }
    try {
      const response = await fetch("/api/v1/developer-sandbox/validate", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-csrf-token": csrfToken },
        body: JSON.stringify({ endpoint: endpointKey, payload: parsedPayload }),
      });
      const body = await response.json() as ValidationResult & { message?: string };
      if (!response.ok) throw new Error(body.message ?? `Sandbox validation failed with HTTP ${response.status}.`);
      setResult(body);
    } catch (error: unknown) {
      setRequestError(error instanceof Error ? error.message : "Could not validate the payload. Try again.");
    } finally { setPending(false); }
  }

  return <div className="developer-sandbox-workspace">
    <div className="developer-sandbox-toolbar">
      <label>Contract to test<select value={endpointKey} onChange={(event) => changeEndpoint(event.target.value as EndpointKey)}>{endpoints.map((endpoint) => <option key={endpoint.key} value={endpoint.key}>{endpoint.name}</option>)}</select></label>
      <div className="developer-sandbox-route"><span>Route</span><code>POST {selected.path}</code><span>Required scope</span><code>{selected.scope}</code></div>
      <div className="developer-sandbox-toolbar-actions"><button type="button" className="secondary-button" onClick={loadSample}><RotateCcw size={15} /> Load sample</button><button type="button" className="primary-button" onClick={validatePayload} disabled={pending || formattedSize > 100_000}><FlaskConical size={16} />{pending ? "Validating…" : "Validate payload"}</button></div>
    </div>
    <label className="developer-sandbox-editor-label" htmlFor="developer-sandbox-json">Request body <span>{formattedSize.toLocaleString()} / 100,000 bytes</span></label>
    <textarea id="developer-sandbox-json" className="developer-sandbox-editor" value={payload} onChange={(event) => { setPayload(event.target.value); setResult(null); }} spellCheck={false} autoCapitalize="off" autoCorrect="off" maxLength={100_000} aria-describedby="developer-sandbox-editor-help" />
    <p id="developer-sandbox-editor-help" className="developer-sandbox-editor-help">Paste or edit JSON for contract validation. Do not enter real learner records, secrets or production payment details.</p>
    {formattedSize > 100_000 && <p className="developer-sandbox-error" role="alert">Payload exceeds the 100 KB sandbox limit.</p>}
    {requestError && <div className="developer-sandbox-error" role="alert"><AlertCircle size={17} /><span>{requestError}</span></div>}
    {result && <section className={`developer-sandbox-result ${result.valid ? "is-valid" : "is-invalid"}`} aria-live="polite"><div className="developer-sandbox-result-heading">{result.valid ? <CheckCircle2 size={19} /> : <AlertCircle size={19} />}<strong>{result.valid ? "Contract validation passed" : `Found ${result.issues.length} validation issue${result.issues.length === 1 ? "" : "s"}`}</strong><span>{selected.name}</span></div>{result.valid ? <p>Payload matches the current server-side schema. This check did not issue a token, call an ingestion route, or write data.</p> : <ul>{result.issues.map((issue, index) => <li key={`${issue.path}-${index}`}><code>{issue.path || "payload"}</code><span>{issue.message}</span></li>)}</ul>}</section>}
    <section className="developer-sandbox-boundary"><ShieldCheck size={18} /><div><strong>Isolated contract validation</strong><p>The authenticated sandbox endpoint validates against EduMonitor’s schemas and does not contact production ingestion services or persist the submitted payload.</p></div></section>
    <section className="developer-sandbox-next"><div><span className="developer-sandbox-next-icon"><CircleHelp size={18} /></span><div><strong>Ready to request production access?</strong><p>After your school is approved, an authorized integration administrator provisions the school connection. A reviewer must approve the pending integration before it can request normal production scopes.</p></div></div>{canManageIntegrations ? <Link className="public-button public-button-primary" href="/integrations">Open Integrations <ArrowRight size={15} /></Link> : <Link className="public-button public-button-primary" href="/schools/integration-guide">Read approval guide <ArrowRight size={15} /></Link>}</section>
  </div>;
}
