import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Braces,
  CircleHelp,
  Clock3,
  Database,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import { CopyableCode } from "@/components/public-site/developer-reference";
import { PageIntro, PublicEyebrow } from "@/components/public-site/public-shell";

export const metadata: Metadata = {
  title: "Developer resources",
  description: "Technical onboarding, API contracts and secure integration guidance for school systems reporting to EduMonitor Kenya.",
  alternates: { canonical: "/developers" },
};

const journey = [
  { icon: BadgeCheck, title: "School is reviewed", copy: "A school registration and approval is completed through the Ministry’s registry process." },
  { icon: LockKeyhole, title: "Integration is provisioned", copy: "An authorized government administrator assigns a source system and the minimum required scopes." },
  { icon: Braces, title: "Reports follow contracts", copy: "Your backend sends versioned, validated JSON payloads to the specific ingestion routes." },
  { icon: RefreshCw, title: "Delivery is reconciled", copy: "Your outbox records outcomes and retries transient failures using the same idempotency key." },
];

const capabilities = [
  { title: "Client credentials", copy: "A server-to-server client-credentials grant returns a short-lived bearer token. Credentials are issued in the authenticated government portal.", icon: LockKeyhole },
  { title: "Scope-based ingestion", copy: "Separate permissions cover registry, enrolment, attendance, staffing and finance reporting.", icon: Waypoints },
  { title: "Strict payload validation", copy: "Requests are checked against versioned schemas, date rules, bounded counts and decimal string formats.", icon: ShieldCheck },
  { title: "Idempotent writes", copy: "A stable key identifies one logical report so retried deliveries do not create duplicate data.", icon: Database },
];

const envExample = `EDUMONITOR_API_ORIGIN=https://edumonitor.digidwel.com
EDUMONITOR_CLIENT_ID=<provisioned-client-id>
EDUMONITOR_CLIENT_SECRET=<provisioned-secret>`;

export default function DevelopersPage() {
  return <div className="public-page public-developers-page">
    <PageIntro eyebrow="Ministry of Education · Developer centre" title="Build a reliable reporting connection." description="Technical resources for school-system teams integrating with EduMonitor. The API is designed for approved server-side integrations that report defined school indicators to authorized government users." />

    <section className="developer-hero-notice"><div className="developer-hero-notice-icon"><LockKeyhole size={22} /></div><div><strong>Create a developer account to test request contracts.</strong><p>Registration gives access to the guarded schema sandbox only. Production client credentials are provisioned for an approved school, then a reviewer must approve the pending integration before it goes live.</p></div><div className="developer-hero-actions"><Link className="public-button public-button-primary" href="/developers/signup">Create developer account</Link><Link className="public-button public-button-light" href="/developers/login">Sign in</Link></div></section>

    <section className="developer-journey-section"><div className="developer-section-heading"><div><PublicEyebrow>Integration lifecycle</PublicEyebrow><h2>Four steps from approval to monitoring.</h2></div><p>Registration, authorization and data delivery are deliberate steps. Creating an integration key does not approve a school.</p></div><div className="developer-journey">{journey.map((step, index) => { const Icon = step.icon; return <article key={step.title}><span className="developer-journey-number">0{index + 1}</span><span className="developer-journey-icon"><Icon size={19} /></span><h3>{step.title}</h3><p>{step.copy}</p></article>; })}</div></section>

    <section className="developer-capabilities-section"><div className="developer-section-heading"><div><PublicEyebrow>Platform capabilities</PublicEyebrow><h2>Built around controlled, auditable reporting.</h2></div></div><div className="developer-capabilities">{capabilities.map((item) => { const Icon = item.icon; return <article key={item.title}><span><Icon size={19} /></span><div><h3>{item.title}</h3><p>{item.copy}</p></div></article>; })}</div></section>

    <section className="developer-quickstart"><div className="developer-quickstart-copy"><PublicEyebrow>Quick start · server configuration</PublicEyebrow><h2>Use an origin and credentials supplied for your integration.</h2><p>The origin is the EduMonitor deployment address. Append <code>/api/v1</code> in your request code. The example uses placeholders and is not a credential source.</p><div className="developer-quickstart-links"><Link className="public-button public-button-primary" href="/developers/api">Open API reference <ArrowRight size={16} /></Link><Link className="public-button public-button-light" href="/developers/login">Sign in to sandbox</Link><Link className="public-button public-button-text" href="/schools/integration-guide">Step-by-step guide</Link></div></div><div className="developer-env-code"><div><span>Server environment</span><span>Keep private</span></div><CopyableCode code={envExample} /><p>Do not prefix credentials with <code>NEXT_PUBLIC_</code>. Use your platform’s secret settings for deployed systems.</p></div></section>

    <section className="developer-reference-links"><div><span><Braces size={20} /></span><div><PublicEyebrow>API reference</PublicEyebrow><h2>Routes, scopes, examples and schema notes.</h2><p>Search implemented ingestion endpoints by data group, field or scope. Check the reference before sending a payload.</p></div><Link className="public-button public-button-primary" href="/developers/api">Browse API reference <ArrowRight size={16} /></Link></div><div><span><CircleHelp size={20} /></span><div><PublicEyebrow>Integration support</PublicEyebrow><h2>Need help diagnosing a request?</h2><p>Include the route, approximate time, HTTP status and request reference. Never include access tokens, client secrets or identifiable learner records.</p></div><Link className="public-button public-button-light" href="/help">Visit help centre <ArrowRight size={16} /></Link></div></section>

    <section className="developer-boundary"><div><Clock3 size={20} /><strong>Current API availability</strong></div><p>The guarded sandbox is available to registered developer accounts and authorized integration administrators. It validates request contracts only; it does not call production ingestion or persist payloads. No isolated live API sandbox, school-data pull API or public credential provisioning endpoint is configured.</p></section>
  </div>;
}
