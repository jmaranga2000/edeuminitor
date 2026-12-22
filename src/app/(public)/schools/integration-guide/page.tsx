import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CircleCheck, KeyRound, RefreshCw, Send } from "lucide-react";
import { PageIntro, PublicEyebrow } from "@/components/public-site/public-shell";

export const metadata: Metadata = {
  title: "School integration guide",
  description: "How an approved school system connects to EduMonitor through scoped client credentials and ingestion contracts.",
  alternates: { canonical: "/schools/integration-guide" },
};

const process = [
  { icon: BadgeCheck, title: "School approval", copy: "Register or confirm the school record. An authorized government reviewer approves the school before a standard integration is activated." },
  { icon: KeyRound, title: "Credential provisioning", copy: "A government administrator provisions the system integration for that approved school and shares the generated client credentials securely." },
  { icon: Send, title: "Scoped reporting", copy: "The source system requests a short lived bearer token with only the granted scopes, then posts valid reports to the documented ingestion endpoints." },
  { icon: RefreshCw, title: "Safe retries", copy: "Every write includes a unique idempotency key. Retrying the same report does not mean creating a second report." },
];

export default function SchoolIntegrationGuidePage() {
  return <div className="public-page">
    <PageIntro eyebrow="School systems" title="Connect once. Report through approved contracts." description="EduMonitor accepts data from approved school systems through scoped machine credentials and versioned ingestion operations." />
    <section className="public-integration-flow">{process.map((item, index) => { const Icon = item.icon; return <article key={item.title}><span className="public-step-no">0{index + 1}</span><Icon size={23} /><h2>{item.title}</h2><p>{item.copy}</p></article>; })}</section>
    <section className="public-integration-columns">
      <article><PublicEyebrow>Available reporting groups</PublicEyebrow><h2>Send only what the contract accepts.</h2><ul><li>School profile and operating context</li><li>Aggregate learner enrolment by grade, stream and gender</li><li>Aggregate learner and staff attendance</li><li>Staff category totals</li><li>Fee structures, finance transactions and period summaries</li></ul><p>Some fields support suppression so small groups can be withheld rather than disclosed.</p></article>
      <article className="public-integration-requirements"><PublicEyebrow>Integration essentials</PublicEyebrow><h2>Keep credentials and records safe.</h2><ul><li>Use credentials issued for the specific approved school and source system.</li><li>Store client secrets in a server-side secret manager or protected environment.</li><li>Send credentials only over HTTPS and never place them in browser code or logs.</li><li>Use the exact permission scope for the endpoint and request only needed scopes.</li><li>Use unique idempotency keys and follow response status codes when retrying.</li><li>Do not send names, passwords or payment credentials in monitoring payloads.</li></ul></article>
    </section>
    <section className="public-note-panel"><CircleCheck size={21} /><div><strong>There is no public sandbox configured.</strong><p>Use the API reference for current route and payload contracts. Integration credentials are provisioned through the authenticated government portal; the public website does not issue keys.</p></div><Link href="/developers/api">Open API reference <ArrowRight size={15} /></Link></section>
  </div>;
}
