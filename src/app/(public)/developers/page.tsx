import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Braces, CircleHelp, LockKeyhole, RefreshCw } from "lucide-react";
import { PageIntro, PublicEyebrow } from "@/components/public-site/public-shell";

export const metadata: Metadata = {
  title: "Developer resources",
  description: "Integration resources for teams sending authorized school reporting data to EduMonitor Kenya.",
  alternates: { canonical: "/developers" },
};

const resources = [
  { icon: Braces, title: "API reference", text: "See the implemented client token and school reporting ingestion operations with example request bodies.", href: "/developers/api", action: "Explore API routes" },
  { icon: RefreshCw, title: "Integration guide", text: "Follow the school approval, credential provisioning, scoped reporting and safe retry process.", href: "/schools/integration-guide", action: "Read integration guide" },
  { icon: CircleHelp, title: "Help centre", text: "Find answers about registration, integration credentials, data privacy and developer support.", href: "/help", action: "Browse help" },
];

export default function DevelopersPage() {
  return <div className="public-page">
    <PageIntro eyebrow="Developer centre" title="Build reporting connections with care." description="EduMonitor integrations send approved school reporting data through defined contracts. Start with the school approval process, use scoped credentials and validate payloads before sending." />
    <section className="public-developer-notice"><LockKeyhole size={23} /><div><strong>Credentials are private and scoped.</strong><p>Integration client credentials are provisioned for an approved school inside the authenticated government portal. Never paste secrets into a web form, source repository, browser bundle or support request.</p></div></section>
    <section className="public-developer-resource-grid">{resources.map((resource) => { const Icon = resource.icon; return <article key={resource.href}><span><Icon size={22} /></span><h2>{resource.title}</h2><p>{resource.text}</p><Link href={resource.href}>{resource.action} <ArrowRight size={16} /></Link></article>; })}</section>
    <section className="public-contract-callout"><div><PublicEyebrow>Current contract boundary</PublicEyebrow><h2>Check the route and schema before you build.</h2><p>The reference documents the APIs currently implemented by EduMonitor. A public pull API, test sandbox and automatic credential creation endpoint are not available here.</p></div><Link href="/developers/api" className="public-button public-button-primary">View current API <ArrowRight size={16} /></Link></section>
  </div>;
}
