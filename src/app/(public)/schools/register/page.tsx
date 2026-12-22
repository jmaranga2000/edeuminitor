import type { Metadata } from "next";
import { FileCheck2, MapPin, ShieldCheck } from "lucide-react";
import { PageIntro } from "@/components/public-site/public-shell";
import { SchoolRegistrationForm } from "@/components/public-site/school-registration-form";

export const metadata: Metadata = {
  title: "Register a school",
  description: "Submit school details for review in the EduMonitor Kenya school registry.",
  alternates: { canonical: "/schools/register" },
};

export default function SchoolRegistrationPage() {
  return <div className="public-page public-registration-page">
    <PageIntro eyebrow="School registry" title="Register a school with EduMonitor." description="Submit an official school record for review. A registration request does not immediately activate the school or create integration credentials." />
    <div className="public-registration-layout">
      <aside className="public-registration-aside">
        <h2>Before you begin</h2>
        <p>Have the school’s official code and location information ready. The coordinates must be inside the selected ward.</p>
        <div><span><FileCheck2 size={18} /></span><p><strong>Review comes first</strong><small>Government reviewers assess submitted school details before approval.</small></p></div>
        <div><span><MapPin size={18} /></span><p><strong>Location is required</strong><small>Choose active geography and provide the school’s in-ward GPS point.</small></p></div>
        <div><span><ShieldCheck size={18} /></span><p><strong>Use an authorized contact</strong><small>Provide a person permitted to submit the record for the school.</small></p></div>
        <div className="public-aside-callout"><strong>Documents</strong><p>This form does not accept file uploads. If verification documents are needed, the reviewer will request them through the configured secure process.</p></div>
      </aside>
      <SchoolRegistrationForm />
    </div>
  </div>;
}
