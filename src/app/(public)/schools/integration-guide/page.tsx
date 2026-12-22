import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Code2,
  FileCheck2,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import { CopyableCode } from "@/components/public-site/developer-reference";
import { PageIntro, PublicEyebrow } from "@/components/public-site/public-shell";

export const metadata: Metadata = {
  title: "School system integration guide",
  description: "A practical guide to connecting an approved school system to EduMonitor with client credentials, scoped ingestion routes and safe retries.",
  alternates: { canonical: "/schools/integration-guide" },
};

const steps = [
  { icon: FileCheck2, title: "Confirm the school record", copy: "The school needs a valid registry record with its official code, active geography and reviewed operating details. An integration is tied to one school." },
  { icon: BadgeCheck, title: "Get government approval", copy: "A government reviewer approves the school. Standard reporting credentials are provisioned only for an approved, active school." },
  { icon: KeyRound, title: "Receive credentials securely", copy: "An authorized government integration administrator creates a client ID and one-time client secret for the source system." },
  { icon: Code2, title: "Request a scoped token", copy: "Your backend exchanges the client credentials for a short-lived bearer token and asks only for the permissions it needs." },
  { icon: Waypoints, title: "Send and reconcile reports", copy: "Post schema-valid payloads with stable idempotency keys. Track the returned result and retry transient failures safely." },
];

const endpoints = [
  ["School profile", "POST", "/ingestion/school-profile", "school.profile.write", "School name, address, locality, level, mode and GPS point."],
  ["Learner attendance", "POST", "/ingestion/attendance", "attendance.write", "Daily aggregate attendance by academic year, date, grade and stream."],
  ["Learner enrolment", "POST", "/ingestion/enrollment", "enrollment.write", "Snapshot counts by grade, stream and gender, with suppression support."],
  ["Staff attendance", "POST", "/ingestion/staff-attendance", "staff.write", "Daily attendance totals by staff category."],
  ["Staff snapshot", "POST", "/ingestion/staff", "staff.write", "Staff totals by category, employment status and gender."],
  ["Fee structures", "POST", "/ingestion/fee-structures", "finance.write", "Effective-dated fee items and amounts."],
  ["Finance transactions", "POST", "/ingestion/finance/transactions", "finance.transactions.write", "Payment, refund, reversal or charge records."],
  ["Finance summaries", "POST", "/ingestion/finance/summaries", "finance.write", "Period totals for expected fees, collections, refunds and balances."],
] as const;

const tokenCommand = `curl --request POST \\
  --url "$EDUMONITOR_API_ORIGIN/api/v1/auth/token" \\
  --user "$EDUMONITOR_CLIENT_ID:$EDUMONITOR_CLIENT_SECRET" \\
  --header 'content-type: application/x-www-form-urlencoded' \\
  --data-urlencode 'grant_type=client_credentials' \\
  --data-urlencode 'scope=enrollment.write attendance.write'`;

const reportCommand = `curl --request POST \\
  --url "$EDUMONITOR_API_ORIGIN/api/v1/ingestion/enrollment" \\
  --header "authorization: Bearer $EDUMONITOR_ACCESS_TOKEN" \\
  --header 'content-type: application/json' \\
  --data-binary @enrollment-snapshot.json`;

const reportExample = `{
  "contractVersion": 1,
  "idempotencyKey": "school-1042-enrolment-2026-01-15",
  "sourceSnapshotId": "enrolment-2026-01-15",
  "academicYearId": "AY-2026",
  "asOfDate": "2026-01-15",
  "totalEnrolledCount": 240,
  "grades": [
    {
      "gradeCode": "GRADE-1",
      "schoolLevel": "PRIMARY",
      "streamCode": "A",
      "genderCode": "FEMALE",
      "enrolledCount": 32
    }
  ]
}`;

export default function SchoolIntegrationGuidePage() {
  const origin = process.env.NEXT_PUBLIC_EDUMONITOR_API_ORIGIN?.trim().replace(/\/$/, "") || "https://edumonitor.digidwel.com";
  const apiBase = `${origin}/api/v1`;
  return <div className="public-page public-integration-guide">
    <PageIntro eyebrow="Ministry of Education · System integrations" title="A practical path from school system to national reporting." description="This guide walks school system teams through EduMonitor onboarding, authentication, reporting contracts and safe retries. It documents the live integration model; it does not create credentials or approve a school." />

    <section className="integration-guide-summary" aria-label="Integration summary">
      <div><span><LockKeyhole size={18} /></span><p><strong>Server to server</strong><small>Keep credentials out of browsers.</small></p></div>
      <div><span><Clock3 size={18} /></span><p><strong>15 minute access tokens</strong><small>Request a fresh token when expired.</small></p></div>
      <div><span><RefreshCw size={18} /></span><p><strong>Idempotent writes</strong><small>Retry the same report safely.</small></p></div>
      <div><span><ShieldCheck size={18} /></span><p><strong>Permission scopes</strong><small>Each route checks its scope.</small></p></div>
    </section>

    <section className="integration-guide-section integration-onboarding">
      <div className="integration-guide-heading"><div><PublicEyebrow>01 · Onboarding</PublicEyebrow><h2>Start with the school and its authorized system.</h2><p>School registration, school approval and integration provisioning are separate steps. A public registration request does not activate a school or issue a key.</p></div><Link href="/schools/register" className="public-button public-button-light">Register a school <ArrowRight size={16} /></Link></div>
      <div className="integration-step-grid">{steps.map((step, index) => { const Icon = step.icon; return <article key={step.title}><span className="integration-step-index">STEP 0{index + 1}</span><span className="integration-step-icon"><Icon size={20} /></span><h3>{step.title}</h3><p>{step.copy}</p></article>; })}</div>
      <div className="integration-pending-note"><CircleHelp size={18} /><p><strong>EduCBE profile sync exception:</strong> a pending EduCBE setup may be allowed to request only <code>school.profile.write</code> while the school profile is being completed. Other ingestion scopes require the normal approved and active school state.</p></div>
    </section>

    <section className="integration-guide-section integration-auth-section">
      <div className="integration-guide-heading"><div><PublicEyebrow>02 · Authentication</PublicEyebrow><h2>Exchange credentials for a short-lived token.</h2><p>Token endpoint: <code>{apiBase}/auth/token</code>. Send HTTP Basic credentials and a form-encoded client-credentials grant from your server.</p></div></div>
      <div className="integration-auth-grid">
        <article className="integration-auth-instructions">
          <h3>Keep credentials server-side</h3>
          <p>Store the client ID and secret in your hosting provider’s secret manager or protected server environment. Do not use a <code>NEXT_PUBLIC_</code> variable for credentials, commit secrets, or log authorization headers.</p>
          <div className="integration-token-facts"><div><strong>Token lifetime</strong><span>900 seconds</span></div><div><strong>Grant type</strong><span>client_credentials</span></div><div><strong>Request format</strong><span>form-urlencoded</span></div></div>
          <div className="integration-guide-callout"><AlertTriangle size={17} /><span>The client secret is shown once when provisioned. If it is lost or exposed, ask an integration administrator to rotate it.</span></div>
        </article>
        <article className="integration-code-card"><div className="integration-code-heading"><span>Request an access token</span><span>cURL</span></div><CopyableCode code={tokenCommand} /><p>Omit <code>scope</code> only if your integration is intended to receive every scope already granted to that client. Requesting an ungranted scope is rejected.</p></article>
      </div>
      <div className="integration-token-response"><span>Successful response shape</span><code>{`{ "access_token": "<short-lived-token>", "token_type": "Bearer", "expires_in": 900, "scope": "enrollment.write attendance.write" }`}</code><small>Keep the access token private and refresh it after expiry. Do not request a new token for every individual report.</small></div>
    </section>

    <section className="integration-guide-section integration-endpoints-section">
      <div className="integration-guide-heading"><div><PublicEyebrow>03 · Reporting routes</PublicEyebrow><h2>Choose the endpoint and minimum scope.</h2><p>All endpoints are relative to <code>{apiBase}</code> and require <code>Authorization: Bearer &lt;access-token&gt;</code>.</p></div><Link href="/developers/api" className="public-text-link">Full API examples <ArrowRight size={16} /></Link></div>
      <div className="integration-endpoint-table-wrap"><table className="integration-endpoint-table"><thead><tr><th>Data group</th><th>Method and route</th><th>Required scope</th><th>Purpose</th></tr></thead><tbody>{endpoints.map(([name, method, route, scope, purpose]) => <tr key={route}><td><strong>{name}</strong></td><td><span className="integration-method">{method}</span><code>{route}</code></td><td><code>{scope}</code></td><td>{purpose}</td></tr>)}</tbody></table></div>
      <div className="integration-route-rule"><ShieldCheck size={18} /><p>Credentials are bound to one school and one source system. A token cannot grant a route outside the integration’s approved scopes.</p></div>
    </section>

    <section className="integration-guide-section integration-payload-section">
      <div className="integration-guide-heading"><div><PublicEyebrow>04 · Payloads and identity</PublicEyebrow><h2>Send stable, aggregate reports.</h2><p>Each request is checked against a strict schema. Unknown fields and invalid counts are rejected instead of silently accepted.</p></div></div>
      <div className="integration-payload-grid">
        <article className="integration-payload-example"><div className="integration-code-heading"><span>Enrollment snapshot · JSON</span><span>Example</span></div><CopyableCode code={reportExample} /></article>
        <article className="integration-payload-rules"><h3>Rules that apply across reports</h3><ul>
          <li><strong>Version the contract.</strong> Send <code>contractVersion: 1</code> and validate against the API reference before deploying a change.</li>
          <li><strong>Use stable source IDs.</strong> Source record and academic-year identifiers must be meaningful to your integration and valid for the school.</li>
          <li><strong>Use decimal strings for money.</strong> Amounts use values such as <code>"2500.00"</code>, not floating-point JSON numbers.</li>
          <li><strong>Represent suppressed counts as null.</strong> Set the suppression flag and reason; do not replace a withheld value with zero.</li>
          <li><strong>Send only reporting data.</strong> Do not send passwords, payment credentials or unnecessary learner-identifying information.</li>
        </ul></article>
      </div>
    </section>

    <section className="integration-guide-section integration-retry-section">
      <div className="integration-guide-heading"><div><PublicEyebrow>05 · Delivery and recovery</PublicEyebrow><h2>Retry safely and make failures visible.</h2><p>Use a durable outbox or job queue in your source system. Record the source ID, idempotency key, attempt time, HTTP status and EduMonitor response reference.</p></div></div>
      <div className="integration-retry-grid">
        <article><span className="integration-http-code integration-code-2xx">2xx</span><h3>Accepted</h3><p>Persist the response and mark that source report delivered. Avoid resubmitting it with a new idempotency key.</p></article>
        <article><span className="integration-http-code integration-code-4xx">400</span><h3>Fix the payload</h3><p>Schema or business validation failed. Read the response fields, correct the report and submit a corrected payload.</p></article>
        <article><span className="integration-http-code integration-code-4xx">401 / 403</span><h3>Check credentials and scope</h3><p>Refresh an expired token. For a scope denial or invalid client, contact the integration administrator; do not loop retries.</p></article>
        <article><span className="integration-http-code integration-code-warn">409 / 429 / 5xx</span><h3>Retry with control</h3><p>Keep the same idempotency key for the same payload. Back off with jitter for rate limits and temporary server failures. Resolve conflicting payloads before retrying.</p></article>
      </div>
      <div className="integration-retry-example"><div><strong>Send a report with its bearer token</strong><small>Example: enrollment snapshot</small></div><CopyableCode code={reportCommand} /></div>
    </section>

    <section className="integration-guide-section integration-security-section">
      <div className="integration-security-icon"><LockKeyhole size={22} /></div><div><PublicEyebrow>Security and privacy</PublicEyebrow><h2>Protect the school’s credentials and reported data.</h2><div className="integration-security-grid"><p><CheckCircle2 size={16} /> Use HTTPS and server-side secret storage.</p><p><CheckCircle2 size={16} /> Limit scopes to the reporting features you use.</p><p><CheckCircle2 size={16} /> Rotate a secret if it was shared or exposed.</p><p><CheckCircle2 size={16} /> Suppress small groups where the contract requires it.</p><p><CheckCircle2 size={16} /> Keep personal and financial credentials out of payloads.</p><p><CheckCircle2 size={16} /> Restrict sync logs and redact bearer tokens.</p></div></div>
    </section>

    <section className="integration-guide-bottom"><div><PublicEyebrow>Before production</PublicEyebrow><h2>Validate against the current API reference.</h2><p>The guarded developer workspace checks request schemas but does not call live endpoints. No isolated live API sandbox is configured. Use your organization’s approved deployment environment and provisioned school integration for end-to-end testing.</p></div><div className="integration-guide-bottom-actions"><Link className="public-button public-button-primary" href="/developers/sandbox">Open guarded sandbox <ArrowRight size={16} /></Link><Link className="public-button public-button-light" href="/developers/api">API reference <ArrowRight size={16} /></Link></div></section>
  </div>;
}
