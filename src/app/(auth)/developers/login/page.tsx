import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Developer sign in | EduMonitor Kenya" };

export default function DeveloperLoginPage() {
  return (
    <main className="page-shell auth-shell">
      <Link className="auth-back-home" href="/"><ArrowLeft size={16} /> Back to home</Link>
      <header className="brand-row">
        <div className="brand-mark" aria-hidden="true">EM</div>
        <div><p className="eyebrow">EDUMONITOR KENYA</p><p className="brand-subtitle">Developer access</p></div>
      </header>
      <section className="auth-panel">
        <p className="eyebrow">DEVELOPER SIGN IN</p>
        <h1>Sign in to your sandbox</h1>
        <p className="intro-copy">Use the email address and password for your developer account. Government accounts with integration access can also use the sandbox.</p>
        <LoginForm returnTo="/developers/sandbox" />
        <p className="auth-account-switch">New to EduMonitor developer access? <Link href="/developers/signup">Create an account</Link>.</p>
      </section>
      <footer className="page-footer">EduMonitor Kenya · Developer sandbox access</footer>
    </main>
  );
}
