"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Search } from "lucide-react";

type Endpoint = {
  method: "POST";
  category: "Registry" | "Attendance" | "Enrollment" | "Staff" | "Finance";
  path: string;
  scope: string;
  description: string;
  schemaNotes: string[];
  payload: string;
};
const endpoints: Endpoint[] = [
  { method: "POST", category: "Registry", path: "/ingestion/school-profile", scope: "school.profile.write", description: "Submit the reporting school profile associated with the authenticated integration.", schemaNotes: ["Required: sourceRecordId, schoolName, physicalAddress, locality, latitude, longitude and reportedAt.", "schoolLevel and instructionMode are optional; coordinate values must both be null or both be numbers.", "A pending EduCBE setup may only use this school.profile.write scope while registry details are being completed."], payload: `{
  "contractVersion": 1,
  "idempotencyKey": "school-profile-2026-01",
  "sourceRecordId": "school-profile-2026-01",
  "schoolName": "Example School",
  "physicalAddress": "Example address",
  "locality": "Example locality",
  "schoolLevel": "PRIMARY",
  "instructionMode": "DAY",
  "latitude": -1.2864,
  "longitude": 36.8172,
  "reportedAt": "2026-01-15T09:00:00Z"
}` },
  { method: "POST", category: "Enrollment", path: "/ingestion/enrollment", scope: "enrollment.write", description: "Submit aggregate enrolment counts by academic year, grade, stream and gender. Suppress small cells when required.", schemaNotes: ["Required: sourceSnapshotId, academicYearId, asOfDate and grades.", "Each grade requires gradeCode, genderCode and enrolledCount; optional fields include schoolLevel, streamCode, activeCount and withdrawnCount.", "For a suppressed count, set isSuppressed to true and enrolledCount to null. A non-suppressed count cannot be null."], payload: `{
  "contractVersion": 1,
  "idempotencyKey": "enrollment-2026-01-15",
  "sourceSnapshotId": "snapshot-2026-01-15",
  "academicYearId": "AY-2026",
  "asOfDate": "2026-01-15",
  "totalEnrolledCount": 240,
  "grades": [{
    "gradeCode": "GRADE-1",
    "schoolLevel": "PRIMARY",
    "genderCode": "FEMALE",
    "enrolledCount": 32
  }]
}` },
  { method: "POST", category: "Attendance", path: "/ingestion/attendance", scope: "attendance.write", description: "Submit aggregate daily learner attendance counts by grade and stream.", schemaNotes: ["Required: academicYearId, attendanceDate, gradeCode, enrolledCount, presentCount and absentCount.", "streamCode defaults to an empty string; lateCount, excusedCount and unknownCount default to zero.", "presentCount + absentCount + unknownCount cannot exceed enrolledCount; lateCount cannot exceed presentCount."], payload: `{
  "contractVersion": 1,
  "idempotencyKey": "attendance-2026-01-15-grade-1",
  "academicYearId": "AY-2026",
  "attendanceDate": "2026-01-15",
  "gradeCode": "GRADE-1",
  "streamCode": "A",
  "enrolledCount": 32,
  "presentCount": 29,
  "absentCount": 2,
  "lateCount": 1,
  "excusedCount": 0,
  "unknownCount": 0
}` },
  { method: "POST", category: "Staff", path: "/ingestion/staff", scope: "staff.write", description: "Submit staff totals by category, employment status and gender, with suppression fields where needed.", schemaNotes: ["Required: sourceSnapshotId, academicYearId, asOfDate and categories.", "Each category requires categoryCode, employmentStatus, genderCode and staffCount.", "Use isSuppressed plus a null staffCount for withheld values; do not use zero to represent suppression."], payload: `{
  "contractVersion": 1,
  "idempotencyKey": "staff-2026-01-15",
  "sourceSnapshotId": "staff-snapshot-2026-01-15",
  "academicYearId": "AY-2026",
  "asOfDate": "2026-01-15",
  "categories": [{
    "categoryCode": "TEACHER",
    "employmentStatus": "PERMANENT",
    "genderCode": "FEMALE",
    "staffCount": 12
  }]
}` },
  { method: "POST", category: "Staff", path: "/ingestion/staff-attendance", scope: "staff.write", description: "Submit daily staff attendance totals by staff category.", schemaNotes: ["Required: attendanceDate, staffCategoryCode, totalCount, presentCount and absentCount.", "onLeaveCount and unknownCount default to zero.", "Present, absent, on leave and unknown totals together cannot exceed totalCount."], payload: `{
  "contractVersion": 1,
  "idempotencyKey": "staff-attendance-2026-01-15-teacher",
  "attendanceDate": "2026-01-15",
  "staffCategoryCode": "TEACHER",
  "totalCount": 12,
  "presentCount": 11,
  "absentCount": 1,
  "onLeaveCount": 0,
  "unknownCount": 0
}` },
  { method: "POST", category: "Finance", path: "/ingestion/fee-structures", scope: "finance.write", description: "Submit a school fee structure, its effective dates and fee items.", schemaNotes: ["Required: sourceRecordId, academicYearId, code, name, status, effectiveFrom and at least one item.", "Each item needs itemCode, description and amount. Amounts are non-negative decimal strings with at most two decimal places.", "effectiveTo is optional or null and cannot be earlier than effectiveFrom."], payload: `{
  "contractVersion": 1,
  "idempotencyKey": "fees-2026-term-1",
  "sourceRecordId": "fee-structure-2026-term-1",
  "academicYearId": "AY-2026",
  "code": "TERM-1-2026",
  "name": "Term 1 2026",
  "currency": "KES",
  "status": "ACTIVE",
  "effectiveFrom": "2026-01-05",
  "effectiveTo": null,
  "items": [{ "itemCode": "TUITION", "description": "Tuition", "amount": "1000.00", "isMandatory": true }]
}` },
  { method: "POST", category: "Finance", path: "/ingestion/finance/transactions", scope: "finance.transactions.write", description: "Submit a payment, refund, reversal or charge. Do not send names or account credentials; use an approved hashed learner reference if needed.", schemaNotes: ["Required: externalTransactionId, academicYearId, transactionType, amount, status and occurredAt.", "amount is a decimal string. studentReferenceHash, feeStructureSourceRecordId, paymentChannel and correlationId are optional.", "Allowed transaction types: PAYMENT, REFUND, REVERSAL or CHARGE."], payload: `{
  "contractVersion": 1,
  "idempotencyKey": "transaction-txn-123",
  "externalTransactionId": "txn-123",
  "academicYearId": "AY-2026",
  "studentReferenceHash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "transactionType": "PAYMENT",
  "paymentChannel": "MPESA",
  "currency": "KES",
  "amount": "2500.00",
  "status": "CONFIRMED",
  "occurredAt": "2026-01-15T09:00:00Z"
}` },
  { method: "POST", category: "Finance", path: "/ingestion/finance/summaries", scope: "finance.write", description: "Submit period totals for expected fees, collections, refunds, reversals and outstanding amounts.", schemaNotes: ["Required: sourceRecordId, academicYearId, periodStart, periodEnd, all five amount fields and reportedAt.", "Money fields are decimal strings or null; currency defaults to KES.", "periodEnd must be on or after periodStart."], payload: `{
  "contractVersion": 1,
  "idempotencyKey": "finance-summary-2026-01",
  "sourceRecordId": "finance-summary-2026-01",
  "academicYearId": "AY-2026",
  "periodStart": "2026-01-01",
  "periodEnd": "2026-01-31",
  "currency": "KES",
  "expectedAmount": "100000.00",
  "confirmedCollectionsAmount": "80000.00",
  "refundsAmount": "0.00",
  "reversalsAmount": "0.00",
  "outstandingAmount": "20000.00",
  "reportedAt": "2026-02-01T09:00:00Z"
}` },
];

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { setCopied(false); }
  }
  return <button type="button" className="public-copy-button" onClick={copy} aria-label={copied ? "Copied" : "Copy code"}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy"}</button>;
}

export function ApiReferenceClient({ apiBase }: { apiBase: string }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return endpoints.filter((endpoint) => {
      const matchesCategory = category === "ALL" || endpoint.category === category;
      const searchable = `${endpoint.path} ${endpoint.scope} ${endpoint.description} ${endpoint.payload} ${endpoint.schemaNotes.join(" ")}`.toLowerCase();
      return matchesCategory && (!query || searchable.includes(query));
    });
  }, [category, search]);
  return <>
    <div className="public-api-filters"><label className="public-docs-search"><Search size={18} /><span className="sr-only">Search endpoints</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search routes, fields, scopes…" /></label><label className="public-api-category-filter"><span>Data group</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="ALL">All groups</option><option value="Registry">Registry</option><option value="Attendance">Attendance</option><option value="Enrollment">Enrollment</option><option value="Staff">Staff</option><option value="Finance">Finance</option></select></label></div>
    <p className="public-search-count" aria-live="polite">{filtered.length} endpoint{filtered.length === 1 ? "" : "s"} shown</p>
    <div className="public-endpoint-list">
      {filtered.map((endpoint) => <article className="public-endpoint-card" key={endpoint.path}>
        <div className="public-endpoint-heading"><div><span className="public-method">{endpoint.method}</span><code>{endpoint.path}</code><span className="public-endpoint-category">{endpoint.category}</span></div><span className="public-scope">Scope: {endpoint.scope}</span></div>
        <div className="public-endpoint-url"><span>Request URL</span><code>{apiBase}{endpoint.path}</code></div>
        <p>{endpoint.description}</p>
        <details><summary>Schema notes and request example</summary><div className="public-endpoint-schema"><p>Every write also requires <code>contractVersion</code> (currently <code>1</code>) and a unique <code>idempotencyKey</code>.</p><ul>{endpoint.schemaNotes.map((note) => <li key={note}>{note}</li>)}</ul></div><div className="public-code-wrap"><CopyButton value={endpoint.payload} /><pre><code>{endpoint.payload}</code></pre></div></details>
      </article>)}
      {!filtered.length && <div className="public-empty-search">No endpoint matches that search. Try a route name, field, or scope.</div>}
    </div>
  </>;
}

export function CopyableCode({ code }: { code: string }) {
  return <div className="public-code-wrap"><CopyButton value={code} /><pre><code>{code}</code></pre></div>;
}
