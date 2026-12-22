import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Eye, Layers3, ShieldCheck, Target } from "lucide-react";
import { PageIntro, PublicEyebrow } from "@/components/public-site/public-shell";

export const metadata: Metadata = {
  title: "About EduMonitor",
  description: "Learn about EduMonitor Kenya’s role in education monitoring, reporting and public planning.",
  alternates: { canonical: "/about" },
};

const principles = [
  { icon: Target, title: "Built for public oversight", copy: "EduMonitor supports authorized government users with a national view of submitted school information and indicators." },
  { icon: Layers3, title: "Works with existing systems", copy: "Schools can continue using their operational software. Approved integrations send agreed reporting data through documented contracts." },
  { icon: ShieldCheck, title: "Access follows role and scope", copy: "Sensitive monitoring information is served through authenticated roles and assigned geographic access." },
  { icon: Eye, title: "Clear about what is known", copy: "The platform presents data that has been submitted and reviewed. It does not invent coverage, totals or live status claims." },
];

export default function AboutPage() {
  return <div className="public-page public-about-page">
    <PageIntro eyebrow="About the platform" title="A shared view for better education planning." description="EduMonitor is a national education monitoring and reporting platform. It helps authorized government teams understand school information and submitted indicators across the country." />
    <section className="public-about-statement"><PublicEyebrow>Our role</PublicEyebrow><h2>Connect information for planning and oversight.</h2><p>EduMonitor receives school registry and reporting information from approved sources, organizes it by geography and makes it available to users who are authorized to act on it. It complements school management systems; it does not replace them.</p></section>
    <section className="public-principle-grid">{principles.map((item, index) => { const Icon = item.icon; return <article key={item.title}><span className="public-principle-no">0{index + 1}</span><Icon size={22} /><h3>{item.title}</h3><p>{item.copy}</p></article>; })}</section>
    <section className="public-about-next"><div><PublicEyebrow>For schools and system teams</PublicEyebrow><h2>Use the approved registration and integration process.</h2><p>School registration is reviewed before a school is activated. System connections are provisioned separately through the authenticated government portal.</p></div><div className="public-button-stack"><Link className="public-button public-button-primary" href="/schools/register">Register a school <ArrowRight size={16} /></Link><Link className="public-button public-button-light" href="/schools/integration-guide">Read the integration guide</Link></div></section>
  </div>;
}
