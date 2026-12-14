import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Sign in | EduMonitor Kenya" };

const messages: Record<string, string> = {
  not_authorized: "Your government identity is not provisioned for EduMonitor. Contact the authorized access administrator.",
  sign_in_failed: "Sign-in could not be completed. Please try again.",
  sign_in_incomplete: "The identity provider did not complete the sign-in response.",
  identity_unavailable: "The identity service is temporarily unavailable.",
};

export default async function LoginPage({ searchParams }: { searchParams?: Promise<{ error?: string }> }) {
  const params = searchParams ? await searchParams : {};
  const message = params.error ? messages[params.error] : undefined;
  return (
    <main className="page-shell auth-shell">
      <header className="brand-row">
        <div className="brand-mark" aria-hidden="true">EM</div>
        <div><p className="eyebrow">EDUMONITOR KENYA</p><p className="brand-subtitle">Government portal</p></div>
      </header>
      <section className="auth-panel">
        <p className="eyebrow">AUTHORIZED ACCESS</p>
        <h1>Sign in to EduMonitor</h1>
        <p className="intro-copy">Use your government identity provider account. Access is granted only to accounts provisioned by an authorized administrator.</p>
        {message && <div className="notice notice-error" role="alert">{message}</div>}
        <Link className="primary-button auth-login-button" href="/api/v1/auth/login?returnTo=%2Fschools">Continue with government sign-in</Link>
        <p className="workspace-footnote">Your role and geographic access are checked each time you use protected data.</p>
      </section>
      <footer className="page-footer">EduMonitor Kenya · Government education monitoring</footer>
    </main>
  );
}

