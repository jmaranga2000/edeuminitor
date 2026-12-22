import type { Metadata } from "next";
import { LifeBuoy, MessageSquareText, ShieldCheck } from "lucide-react";
import { HelpSearch } from "@/components/public-site/help-search";
import { SupportForm } from "@/components/public-site/support-form";
import { PageIntro, PublicEyebrow } from "@/components/public-site/public-shell";

export const metadata: Metadata = {
  title: "Help centre",
  description: "Find help with EduMonitor school registration, integrations, API access and data privacy.",
  alternates: { canonical: "/help" },
};

export default function HelpPage() {
  return <div className="public-page public-help-page">
    <PageIntro eyebrow="Help centre" title="Find an answer or send a help request." description="Search guidance on school registration, integrations and developer access. For individual help, submit a request and save the returned reference." />
    <div className="public-help-layout">
      <section className="public-help-main"><div className="public-block-heading"><div><PublicEyebrow>Self-service</PublicEyebrow><h2>Frequently asked questions</h2></div><span><LifeBuoy size={19} /></span></div><HelpSearch /></section>
      <aside className="public-help-aside"><div className="public-help-aside-heading"><span><MessageSquareText size={19} /></span><div><PublicEyebrow>Support request</PublicEyebrow><h2>Still need help?</h2></div></div><p>Describe the issue and include the page, operation, approximate time and HTTP status if relevant. A request reference will be shown after the request is saved.</p><div className="public-help-safety"><ShieldCheck size={17} /><span>Never include passwords, API secrets, payment credentials or identifiable learner records.</span></div><SupportForm /><p className="public-help-email-note">Requests are saved in EduMonitor for follow-up. Email notifications are not configured by this public form.</p></aside>
    </div>
  </div>;
}
