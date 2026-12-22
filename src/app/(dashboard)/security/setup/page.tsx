import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SecuritySetup } from "@/components/auth/security-setup";

export const metadata: Metadata = { title: "Secure your account | EduMonitor Kenya" };

export default function SecuritySetupPage() {
  return (
    <main className="page-shell auth-shell">
      <Link className="auth-back-home" href="/"><ArrowLeft size={16} /> Back to home</Link>
      <header className="brand-row">
        <div className="brand-mark" aria-hidden="true">EM</div>
        <div><p className="eyebrow">EDUMONITOR KENYA</p><p className="brand-subtitle">Account security</p></div>
      </header>
      <section className="auth-panel security-panel">
        <p className="eyebrow">FIRST SIGN-IN</p>
        <h1>Secure your account</h1>
        <SecuritySetup />
      </section>
      <footer className="page-footer">EduMonitor Kenya · Government education monitoring</footer>
    </main>
  );
}
