import type { ReactNode } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";

type SessionResponse = {
  user?: { displayName?: string; email?: string | null };
  principal?: { permissions?: string[] };
};

export default async function DashboardLayout({ children }: Readonly<{ children: ReactNode }>) {
  const cookieStore = await cookies();
  const session = cookieStore.get("edumonitor_session")?.value;
  if (!session) redirect("/login");
  const gateway = (process.env.API_GATEWAY_URL ?? "http://localhost:4000").replace(/\/$/, "");
  let identity: SessionResponse | null = null;
  try {
    const response = await fetch(gateway + "/v1/auth/session", {
      headers: { cookie: "edumonitor_session=" + encodeURIComponent(session) },
      cache: "no-store",
      redirect: "error",
    });
    if (response.ok) identity = await response.json() as SessionResponse;
  } catch {
    redirect("/login?error=identity_unavailable");
  }
  if (!identity?.user?.displayName) redirect("/login");
  const canReadIntegrations = identity.principal?.permissions?.includes("integrations.read") ?? false;
  return (
    <div className="portal-shell">
      <header className="portal-header">
        <Link href="/schools" className="portal-brand">
          <span className="brand-mark" aria-hidden="true">EM</span>
          <span><strong>EduMonitor Kenya</strong><small>Government portal</small></span>
        </Link>
        <nav aria-label="Main navigation">
          <Link href="/schools">Schools</Link>
          <Link href="/geography">Geography</Link>
          {canReadIntegrations && <Link href="/integrations">Integrations</Link>}
        </nav>
        <div className="portal-user">
          <span><strong>{identity.user.displayName}</strong>{identity.user.email && <small>{identity.user.email}</small>}</span>
          <SignOutButton />
        </div>
      </header>
      <div className="portal-content">{children}</div>
    </div>
  );
}

