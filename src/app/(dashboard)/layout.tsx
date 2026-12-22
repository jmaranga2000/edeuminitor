import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PortalShell, type PortalNavigationItem } from "@/components/dashboard/portal-shell";
import { GovernmentAuthService } from "@/api/auth/government-auth.service";
import { connectMongo } from "@/shared/database";

export default async function DashboardLayout({ children }: Readonly<{ children: ReactNode }>) {
  const cookieStore = await cookies();
  const session = cookieStore.get("edumonitor_session")?.value;
  if (!session) redirect("/login");
  let identity: Awaited<ReturnType<GovernmentAuthService["resolveSession"]>> = null;
  try {
    await connectMongo("edumonitor-dashboard-layout");
    identity = await new GovernmentAuthService().resolveSession(session);
  } catch {
    redirect("/login?error=identity_unavailable");
  }
  if (!identity?.displayName) redirect("/login");
  const permissions = new Set(identity.principal.permissions);
  const canReadNational = permissions.has("reports.read") || permissions.has("schools.read");
  const canReadFinance = ["finance.summary.read", "finance.transactions.read", "finance.reconciliation.read"].some((permission) => permissions.has(permission));
  const navigation: PortalNavigationItem[] = [];
  if (canReadNational) navigation.push({ href: "/national", label: "National overview", icon: "dashboard", section: "OVERVIEW" });
  if (permissions.has("schools.read")) navigation.push({ href: "/schools", label: "School registry", icon: "schools", section: "EDUCATION DATA" });
  if (permissions.has("geography.read")) navigation.push(
    { href: "/geography", label: "Geography", icon: "geography", section: "EDUCATION DATA" },
    { href: "/counties", label: "Counties", icon: "county", section: "EDUCATION DATA" },
    { href: "/sub-counties", label: "Sub-counties", icon: "subcounty", section: "EDUCATION DATA" },
  );
  if (permissions.has("attendance.read")) navigation.push({ href: "/attendance", label: "Attendance", icon: "attendance", section: "EDUCATION DATA" });
  if (permissions.has("enrollment.read")) navigation.push(
    { href: "/students", label: "Students", icon: "students", section: "EDUCATION DATA" },
    { href: "/enrollment", label: "Enrollment", icon: "enrollment", section: "EDUCATION DATA" },
  );
  if (permissions.has("staff.read")) navigation.push({ href: "/staff", label: "Staff", icon: "staff", section: "EDUCATION DATA" });
  if (canReadFinance) navigation.push({ href: "/finance", label: "Finance", icon: "finance", section: "OVERSIGHT" });
  if (permissions.has("reports.read")) navigation.push(
    { href: "/performance", label: "Performance", icon: "performance", section: "OVERSIGHT" },
    { href: "/analytics", label: "Analytics", icon: "analytics", section: "OVERSIGHT" },
  );
  if (permissions.has("integrations.read")) navigation.push({ href: "/integrations", label: "Integrations", icon: "integrations", section: "OVERSIGHT" });
  if (permissions.has("integrations.manage") || permissions.has("developers.sandbox")) navigation.push({ href: "/developers/sandbox", label: "Developer sandbox", icon: "integrations", section: "OVERSIGHT" });
  if (permissions.has("users.manage")) navigation.push({ href: "/administration", label: "Administration", icon: "administration", section: "OVERSIGHT" });
  return (
    <PortalShell user={{ displayName: identity.displayName, email: identity.email }} navigation={navigation}>{children}</PortalShell>
  );
}

