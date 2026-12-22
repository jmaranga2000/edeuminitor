import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Sign in | EduMonitor Kenya" };

const messages: Record<string, string> = {
  not_authorized: "Your account is not enabled for EduMonitor. Contact the authorized access administrator.",
  sign_in_failed: "Sign-in could not be completed. Please try again.",
  identity_unavailable: "The sign-in service is temporarily unavailable.",
};

export default async function LoginPage({ searchParams }: { searchParams?: Promise<{ error?: string; returnTo?: string }> }) {
  const params = searchParams ? await searchParams : {};
  const message = params.error ? messages[params.error] : undefined;
  const returnTo = params.returnTo?.startsWith("/") && !params.returnTo.startsWith("//") ? params.returnTo : undefined;
  return (
    <main className="page-shell auth-shell">
      <Link className="auth-back-home" href="/"><ArrowLeft size={16} /> Back to home</Link>
      <header className="brand-row">
        <div className="brand-mark" aria-hidden="true">EM</div>
        <div><p className="eyebrow">EDUMONITOR KENYA</p><p className="brand-subtitle">Government portal</p></div>
      </header>
      <section className="auth-panel">
        <p className="eyebrow">AUTHORIZED ACCESS</p>
        <h1>Sign in to EduMonitor</h1>
        <p className="intro-copy">Sign in with the email address and password associated with your EduMonitor account.</p>
        {message && <div className="notice notice-error" role="alert">{message}</div>}
        <LoginForm {...(returnTo ? { returnTo } : {})} />
        <p className="workspace-footnote">Your role and geographic access are checked for every protected request.</p>
        <p className="workspace-footnote"><Link href="/login">Having trouble signing in?</Link> Contact your access administrator to reset your account.</p>
        <div className="auth-developer-links"><span>Developer account</span><Link href="/developers/login">Sign in</Link><Link href="/developers/signup">Create account</Link></div>
      </section>
      <footer className="page-footer">EduMonitor Kenya · Government education monitoring</footer>
    </main>
  );
}
