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
  const apiServiceUrl = process.env.EDUMONITOR_API_URL;
  if (process.env.VERCEL && !apiServiceUrl) redirect("/login?error=identity_unavailable");
  const gateway = apiServiceUrl ?? "http://localhost:4000";
  const sessionPath = apiServiceUrl ? "/api/v1/auth/session" : "/v1/auth/session";
  let identity: SessionResponse | null = null;
  try {
    const response = await fetch(new URL(sessionPath, gateway), {
      headers: { cookie: "edumonitor_session=" + encodeURIComponent(session) },
      cache: "no-store",
      redirect: "error",
    });
    if (response.ok) identity = await response.json() as SessionResponse;
  } catch {
    redirect("/login?error=identity_unavailable");
  }
  if (!identity?.user?.displayName) redirect("/login");
  const permissions = new Set(identity.principal?.permissions ?? []);
  const canReadNational = permissions.has("reports.read") || permissions.has("schools.read");
  const canReadFinance = ["finance.summary.read", "finance.transactions.read", "finance.reconciliation.read"].some((permission) => permissions.has(permission));
  return (
    <div className="portal-shell">
      <header className="portal-header">
        <Link href={canReadNational ? "/national" : "/schools"} className="portal-brand">
          <span className="brand-mark" aria-hidden="true">EM</span>
          <span><strong>EduMonitor Kenya</strong><small>Government portal</small></span>
        </Link>
        <nav aria-label="Government modules">
          {canReadNational && <Link href="/national">National</Link>}
          {permissions.has("schools.read") && <Link href="/schools">Schools</Link>}
          {permissions.has("geography.read") && <>
            <Link href="/geography">Geography</Link>
            <Link href="/counties">Counties</Link>
            <Link href="/sub-counties">Sub-counties</Link>
          </>}
          {permissions.has("attendance.read") && <Link href="/attendance">Attendance</Link>}
          {permissions.has("enrollment.read") && <Link href="/enrollment">Enrollment</Link>}
          {permissions.has("staff.read") && <Link href="/staff">Staff</Link>}
          {canReadFinance && <Link href="/finance">Finance</Link>}
          {permissions.has("reports.read") && <Link href="/analytics">Analytics</Link>}
          {permissions.has("integrations.read") && <Link href="/integrations">Integrations</Link>}
          {permissions.has("users.manage") && <Link href="/administration">Administration</Link>}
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

