import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DeveloperSignupForm } from "@/components/auth/developer-signup-form";

export const metadata: Metadata = { title: "Create developer account | EduMonitor Kenya" };

export default function DeveloperSignupPage() {
  return (
    <main className="page-shell auth-shell">
      <Link className="auth-back-home" href="/"><ArrowLeft size={16} /> Back to home</Link>
      <header className="brand-row">
        <div className="brand-mark" aria-hidden="true">EM</div>
        <div><p className="eyebrow">EDUMONITOR KENYA</p><p className="brand-subtitle">Developer access</p></div>
      </header>
      <section className="auth-panel">
        <p className="eyebrow">DEVELOPER ACCOUNT</p>
        <h1>Create your account</h1>
        <p className="intro-copy">Register with your email and password to use the guarded contract sandbox. This account has sandbox access only; production integrations still require school approval and reviewer approval.</p>
        <DeveloperSignupForm />
      </section>
      <footer className="page-footer">EduMonitor Kenya · Developer sandbox access</footer>
    </main>
  );
}
