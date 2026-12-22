import type { Metadata } from "next";
import { AlertTriangle, KeyRound, ShieldCheck } from "lucide-react";
import { ApiReferenceClient, CopyableCode } from "@/components/public-site/developer-reference";
import { PageIntro, PublicEyebrow } from "@/components/public-site/public-shell";

export const metadata: Metadata = {
  title: "EduMonitor API reference",
  description: "Current client credentials and school reporting ingestion API contracts for EduMonitor Kenya.",
  alternates: { canonical: "/developers/api" },
};

export default function ApiReferencePage() {
  const origin = process.env.NEXT_PUBLIC_EDUMONITOR_API_ORIGIN?.trim().replace(/\/$/, "") || "https://edumonitor.digidwel.com";
  const tokenUrl = `${origin}/api/v1/auth/token`;
  const tokenCommand = `curl --request POST --url '${tokenUrl}' --user "$EDUMONITOR_CLIENT_ID:$EDUMONITOR_CLIENT_SECRET" --header 'content-type: application/x-www-form-urlencoded' --data-urlencode 'grant_type=client_credentials' --data-urlencode 'scope=enrollment.write'`;
  return <div className="public-page public-api-page">
    <PageIntro eyebrow="API reference · contract version 1" title="Current routes and reporting contracts." description="These examples reflect routes implemented by the EduMonitor API. Replace placeholders with credentials provisioned for your approved school. Do not expose real secrets in browser code or shared examples." />
    <section className="public-api-overview-grid">
      <article><span><KeyRound size={19} /></span><strong>Authentication</strong><p>OAuth-style client credentials with HTTP Basic authentication and short-lived bearer tokens.</p></article>
      <article><span><ShieldCheck size={19} /></span><strong>Route scopes</strong><p>Each ingestion operation checks its required integration permission and approved school.</p></article>
      <article><span><AlertTriangle size={19} /></span><strong>Safe retries</strong><p>POST bodies require unique idempotency keys. Respect validation and rate limit responses.</p></article>
    </section>

    <section className="public-token-section">
      <div><PublicEyebrow>01 · Authentication</PublicEyebrow><h2>Request a short lived access token.</h2><p>Send the token request as form encoded data. Use the provisioned client ID and secret through Basic authentication in a trusted server-side process. The token endpoint accepts <code>client_credentials</code> and an optional space-delimited <code>scope</code>.</p></div>
      <div className="public-token-details"><span>Token endpoint</span><code>{tokenUrl}</code><CopyableCode code={tokenCommand} /><p>The response contains an access token, token type, expiration in seconds and granted scope. Keep the access token private and request another when it expires.</p></div>
    </section>

    <section className="public-route-section"><div className="public-route-heading"><div><PublicEyebrow>02 · Ingestion operations</PublicEyebrow><h2>Search the available reporting routes.</h2><p>All examples use placeholders. Actual data must match the selected school’s approved contract and valid source identifiers.</p></div></div><ApiReferenceClient /></section>
    <section className="public-api-footnotes"><h2>Responses and operational notes</h2><div><article><strong>Validation errors</strong><p>Invalid or incomplete payloads return an HTTP 400 response with field validation details. Correct the payload before retrying.</p></article><article><strong>Rate limits</strong><p>Integration ingestion is rate limited by integration. A 429 response means slow down and retry with backoff.</p></article><article><strong>Duplicates and conflicts</strong><p>Use a stable idempotency key for one logical report. Reusing a key with different content can return a conflict.</p></article><article><strong>Transport and privacy</strong><p>Use HTTPS. Do not include credentials, names or unnecessary personal details in reporting data, request logs or support messages.</p></article></div></section>
  </div>;
}
