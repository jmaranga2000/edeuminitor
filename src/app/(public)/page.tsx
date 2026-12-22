import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, BarChart3, BookOpen, Building2, MapPinned, ShieldCheck, UsersRound } from "lucide-react";
import { PublicEyebrow } from "@/components/public-site/public-shell";

export const metadata: Metadata = {
  title: "Ministry of Education EduMonitor | Republic of Kenya",
  description: "The Ministry of Education’s national education monitoring and reporting platform for authorized government users and school integrations.",
  alternates: { canonical: "/" },
};

const capabilities = [
  { icon: Building2, title: "School registry", text: "Maintain a reviewed national picture of schools, their operating context and geography." },
  { icon: UsersRound, title: "Learner and staff indicators", text: "Bring submitted enrolment, attendance and staff summaries together for monitoring." },
  { icon: BarChart3, title: "Finance reporting", text: "Review reported fee structures and finance summaries within authorized government roles." },
  { icon: MapPinned, title: "Geographic insight", text: "Explore education information by county, constituency and ward." },
];

export default function PublicHomePage() {
  return <>
    <section className="public-hero">
      <div className="public-hero-grid">
        <div className="public-hero-copy">
          <div className="public-ministry-kicker"><span className="public-flag-mark" aria-hidden="true"><i /><i /><i /></span><span>Republic of Kenya</span><span>Ministry of Education</span></div>
          <PublicEyebrow>National education monitoring platform</PublicEyebrow>
          <h1>Education insight for a stronger Kenya.</h1>
          <p>EduMonitor is the Ministry of Education’s national platform for authorized school reporting, education oversight and evidence informed planning.</p>
          <div className="public-hero-actions"><Link className="public-button public-button-primary" href="/schools/register">Register a school <ArrowRight size={17} /></Link><Link className="public-button public-button-light" href="/about">Explore the platform</Link></div>
          <div className="public-hero-note"><ShieldCheck size={17} /><span>Government access is role controlled. Public pages do not display private school records.</span></div>
        </div>
        <div className="public-hero-visual" aria-label="Illustration of education reporting across counties">
          <div className="public-visual-orbit public-orbit-one" /><div className="public-visual-orbit public-orbit-two" />
          <div className="public-visual-emblem"><Image className="public-visual-emblem-image" src="/arm.png" alt="Coat of arms of Kenya" width={204} height={192} /></div>
          <div className="public-visual-ministry"><Image className="public-visual-ministry-logo" src="/education.png" alt="Ministry of Education, Republic of Kenya" width={510} height={103} /></div>
          <div className="public-visual-card public-visual-card-top"><span className="public-visual-dot" />School registry<small>Reviewed school information</small></div>
          <div className="public-visual-card public-visual-card-bottom"><span className="public-visual-bars"><i /><i /><i /><i /></span>Monitoring view<small>Attendance · learners · finance</small></div>
          <div className="public-visual-pin pin-a" /><div className="public-visual-pin pin-b" /><div className="public-visual-pin pin-c" />
        </div>
      </div>
      <div className="public-hero-bottom"><span>MONITOR</span><i /><span>UNDERSTAND</span><i /><span>PLAN</span></div>
    </section>

    <section className="public-section public-capabilities">
      <div className="public-section-heading"><div><PublicEyebrow>One national view</PublicEyebrow><h2>Information for the decisions that matter.</h2></div><p>The Ministry of Education’s EduMonitor platform organizes authorized reporting across schools and geography while source systems continue to run school operations.</p></div>
      <div className="public-capability-grid">{capabilities.map((item, index) => { const Icon = item.icon; return <article className="public-capability-card" key={item.title}><span className="public-card-index">0{index + 1}</span><span className="public-capability-icon"><Icon size={21} /></span><h3>{item.title}</h3><p>{item.text}</p><Link href={index === 0 ? "/schools/register" : "/about"} aria-label={`Learn about ${item.title}`}>Learn more <ArrowRight size={15} /></Link></article>; })}</div>
    </section>

    <section className="public-section public-flow-section">
      <div className="public-flow-intro"><PublicEyebrow>How it works</PublicEyebrow><h2>From school reporting to a more informed picture.</h2><p>Information is submitted through reviewed school records and approved integrations, then made available to authorized users for monitoring and analysis.</p><Link href="/schools/integration-guide" className="public-text-link">See the integration guide <ArrowRight size={16} /></Link></div>
      <div className="public-flow-steps"><article><span>01</span><h3>Connect the school</h3><p>Submit a school registration request with its official code, location and authorized contact.</p></article><article><span>02</span><h3>Review and approve</h3><p>Authorized government users review the school record before approving its reporting integration.</p></article><article><span>03</span><h3>Report through contracts</h3><p>Approved systems send scoped, validated and idempotent reporting data to EduMonitor.</p></article><article><span>04</span><h3>Monitor with context</h3><p>Government users view available indicators based on their role and geographic access.</p></article></div>
    </section>

    <section className="public-section public-trust-band"><div className="public-trust-icon"><ShieldCheck size={26} /></div><div><PublicEyebrow>Ministry platform · responsible by design</PublicEyebrow><h2>Purposeful reporting. Protected access.</h2><p>Public information stays public. Private monitoring data is available only through authenticated, permissioned government access. Integration clients receive scoped credentials through the approved process.</p></div><Link className="public-button public-button-outline" href="/developers/api">Read the API reference <ArrowRight size={16} /></Link></section>

    <section className="public-bottom-cta"><div><PublicEyebrow>Start here</PublicEyebrow><h2>Bring your school into the national registry.</h2><p>Submit a school registration request or review the integration process for an existing school system.</p></div><div><Link className="public-button public-button-primary" href="/schools/register">Start registration <ArrowRight size={16} /></Link><Link className="public-button public-button-text" href="/developers">Developer resources <BookOpen size={16} /></Link></div></section>
  </>;
}
