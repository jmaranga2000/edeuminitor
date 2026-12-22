import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowRight, CheckCircle2, Clock3, KeyRound, LockKeyhole, RefreshCw, ShieldCheck } from "lucide-react";
import { ApiReferenceClient, CopyableCode } from "@/components/public-site/developer-reference";
import { PageIntro, PublicEyebrow } from "@/components/public-site/public-shell";

export const metadata: Metadata = {
  title: "EduMonitor API reference",
  description: "Detailed authentication, scopes, request contracts and ingestion endpoint reference for EduMonitor Kenya.",
  alternates: { canonical: "/developers/api" },
};

export default function ApiReferencePage() {
  const origin = process.env.NEXT_PUBLIC_EDUMONITOR_API_ORIGIN?.trim().replace(/\/$/, "") || "https://edumonitor.digidwel.com";
  const apiBase = `${origin}/api/v1`;
  const tokenUrl = `${apiBase}/auth/token`;
  const tokenCommand = `curl --request POST \\
  --url '${tokenUrl}' \\
  --user "$EDUMONITOR_CLIENT_ID:$EDUMONITOR_CLIENT_SECRET" \\
  --header 'content-type: application/x-www-form-urlencoded' \\
  --data-urlencode 'grant_type=client_credentials' \\
  --data-urlencode 'scope=enrollment.write attendance.write'`;
  const requestCommand = `curl --request POST \\
  --url '${apiBase}/ingestion/enrollment' \\
  --header "authorization: Bearer $EDUMONITOR_ACCESS_TOKEN" \\
  --header 'content-type: application/json' \\
  --data-binary @enrollment-snapshot.json`;

  return <div className="public-page public-api-page public-api-reference-rich">
    <PageIntro eyebrow="Ministry of Education · API reference · contract version 1" title="Integrate against explicit contracts." description="Use this reference to authenticate a provisioned source system, choose the correct permission scope and submit school reporting payloads. Examples contain placeholders and reflect routes currently implemented in EduMonitor." />

    <section className="api-reference-meta"><div><span><KeyRound size={18} /></span><p><strong>Authentication</strong><small>HTTP Basic client credentials</small></p></div><div><span><Clock3 size={18} /></span><p><strong>Bearer-token lifetime</strong><small>900 seconds</small></p></div><div><span><ShieldCheck size={18} /></span><p><strong>API base</strong><small>{apiBase}</small></p></div><div><span><RefreshCw size={18} /></span><p><strong>Write behavior</strong><small>JSON · idempotency key</small></p></div></section>

    <nav className="api-reference-nav" aria-label="API reference sections"><a href="#authentication">Authentication</a><a href="#request-rules">Request rules</a><a href="#endpoints">Endpoints</a><a href="#errors">Errors and retries</a><a href="#security">Security</a></nav>

    <section className="api-reference-section" id="authentication">
      <div className="api-reference-section-heading"><span>01</span><div><PublicEyebrow>Authentication</PublicEyebrow><h2>Request an access token from your backend.</h2><p>The token endpoint accepts the client-credentials grant as form data. Send the provisioned client ID and secret with HTTP Basic authentication. Never make this request from a browser.</p></div></div>
      <div className="api-reference-auth-layout">
        <article className="api-reference-code-card"><div className="api-reference-code-title"><strong>Token request</strong><span>cURL</span></div><CopyableCode code={tokenCommand} /><div className="api-reference-code-caption"><LockKeyhole size={15} /><span>Store <code>EDUMONITOR_CLIENT_ID</code> and <code>EDUMONITOR_CLIENT_SECRET</code> in server-side secret configuration.</span></div></article>
        <article className="api-reference-explain-card"><h3>Token behavior</h3><ul><li>The grant type must be <code>client_credentials</code>.</li><li>Request only scopes granted to the provisioned integration.</li><li>If scope is omitted, the server uses the client’s granted scopes.</li><li>The returned bearer token expires after 900 seconds.</li><li>Fetch a new token when expired; do not fetch one per report.</li></ul></article>
      </div>
      <div className="api-reference-response"><div><span>Response fields</span><code>access_token</code><code>token_type</code><code>expires_in</code><code>scope</code></div><p>Use the value of <code>access_token</code> in the <code>Authorization: Bearer</code> header for ingestion calls. Treat both client credentials and access tokens as secrets.</p></div>
    </section>

    <section className="api-reference-section" id="request-rules">
      <div className="api-reference-section-heading"><span>02</span><div><PublicEyebrow>Common request rules</PublicEyebrow><h2>Keep every write predictable and traceable.</h2><p>These conventions apply to the POST ingestion endpoints below.</p></div></div>
      <div className="api-reference-rules-grid">
        <article><span>01</span><h3>Send JSON to the versioned API</h3><p>Use the configured deployment origin plus <code>/api/v1</code>. Include <code>content-type: application/json</code> and a valid bearer token.</p></article>
        <article><span>02</span><h3>Include the contract and key</h3><p>Include <code>contractVersion: 1</code> and an <code>idempotencyKey</code> in the JSON body. Give each logical report a stable unique key.</p></article>
        <article><span>03</span><h3>Match the strict schema</h3><p>Unknown fields are rejected. Use ISO calendar dates, supported enums, bounded integer counts and decimal strings for money.</p></article>
        <article><span>04</span><h3>Report aggregates only</h3><p>Send only the approved monitoring fields. Use suppression flags with null counts for values that must be withheld.</p></article>
      </div>
      <div className="api-reference-example-row"><div><strong>Example ingestion request</strong><small>Enrollment snapshot; the JSON body is shown in the endpoint details.</small><Link href="#endpoints">Browse schemas <ArrowDown size={14} /></Link></div><CopyableCode code={requestCommand} /></div>
    </section>

    <section className="api-reference-section" id="endpoints">
      <div className="api-reference-section-heading"><span>03</span><div><PublicEyebrow>Endpoint catalogue</PublicEyebrow><h2>Find a route, scope, fields and working example.</h2><p>Search by data group, path, scope, field or schema note. Route names and scopes below match the current API router.</p></div></div>
      <ApiReferenceClient apiBase={apiBase} />
    </section>

    <section className="api-reference-section" id="errors">
      <div className="api-reference-section-heading"><span>04</span><div><PublicEyebrow>Errors and delivery</PublicEyebrow><h2>Make delivery status visible in your system.</h2><p>Persist every attempt and response. Retry only when the request is safe to retry.</p></div></div>
      <div className="api-error-table-wrap"><table className="api-error-table"><thead><tr><th>Status</th><th>Typical cause</th><th>What to do</th></tr></thead><tbody>
        <tr><td><span className="api-status-badge api-status-client">400</span></td><td>Malformed JSON, unsupported field, enum, date or business validation failure.</td><td>Read the response details, correct the payload and submit the corrected data.</td></tr>
        <tr><td><span className="api-status-badge api-status-auth">401</span></td><td>Missing, invalid or expired bearer token; invalid client credentials at token issuance.</td><td>Refresh an expired token. For invalid credentials, stop retries and contact the integration administrator.</td></tr>
        <tr><td><span className="api-status-badge api-status-auth">403</span></td><td>The token does not grant the endpoint’s required scope.</td><td>Check the integration’s provisioned scopes. A token refresh does not add permission.</td></tr>
        <tr><td><span className="api-status-badge api-status-conflict">409</span></td><td>An idempotency key was reused with different content or the operation conflicts with current state.</td><td>Do not change the payload while reusing a key. Reconcile the source record and submit a corrected logical report with an appropriate key.</td></tr>
        <tr><td><span className="api-status-badge api-status-retry">429</span></td><td>Rate limit reached.</td><td>Pause and retry with exponential backoff and jitter. Avoid parallel retry storms.</td></tr>
        <tr><td><span className="api-status-badge api-status-retry">5xx</span></td><td>Temporary service or dependency failure.</td><td>Retry with the same key and payload after backoff. Escalate persistent failures with route, time and request reference.</td></tr>
      </tbody></table></div>
      <div className="api-reference-idempotency"><CheckCircle2 size={19} /><p><strong>Retry rule:</strong> a retry of the same logical report must keep the same idempotency key and payload. If the report itself changes, resolve the prior outcome before sending a corrected report.</p></div>
    </section>

    <section className="api-reference-section api-reference-security" id="security">
      <div className="api-reference-security-icon"><ShieldCheck size={22} /></div><div><PublicEyebrow>05 · Security and privacy</PublicEyebrow><h2>Protect credentials and limit the data you send.</h2><div className="api-reference-security-grid"><p><CheckCircle2 size={15} /> Require HTTPS for every request.</p><p><CheckCircle2 size={15} /> Keep secrets in server-side configuration.</p><p><CheckCircle2 size={15} /> Redact bearer tokens from application logs.</p><p><CheckCircle2 size={15} /> Request only scopes required by the integration.</p><p><CheckCircle2 size={15} /> Never include passwords or payment credentials.</p><p><CheckCircle2 size={15} /> Suppress small groups where required by policy.</p></div></div>
    </section>

    <section className="api-reference-notice"><AlertTriangle size={19} /><div><strong>Use the guarded contract sandbox for payload checks.</strong><p>The sandbox requires an EduMonitor developer account or an authorized integration administrator. It validates schemas only; it does not issue machine tokens, call ingestion routes or store payloads. No isolated live API sandbox is configured.</p></div><Link href="/developers/signup">Create developer account <ArrowRight size={15} /></Link></section>
  </div>;
}
