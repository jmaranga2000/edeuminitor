"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BarChart3,
  Building2,
  ChevronRight,
  GraduationCap,
  LayoutDashboard,
  Map,
  MapPin,
  Menu,
  Plug,
  School,
  Settings2,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { ToastProvider } from "@/components/ui/toast";

export type PortalNavigationIcon = "dashboard" | "schools" | "geography" | "county" | "subcounty" | "attendance" | "students" | "enrollment" | "staff" | "finance" | "performance" | "analytics" | "integrations" | "administration";
export type PortalNavigationItem = { href: string; label: string; icon: PortalNavigationIcon; section: string };

const ICONS: Record<PortalNavigationIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  schools: School,
  geography: Map,
  county: MapPin,
  subcounty: Building2,
  attendance: Users,
  students: GraduationCap,
  enrollment: GraduationCap,
  staff: Users,
  finance: Wallet,
  performance: BarChart3,
  analytics: BarChart3,
  integrations: Plug,
  administration: Settings2,
};

export function PortalShell({
  children,
  user,
  navigation,
}: {
  children: ReactNode;
  user: { displayName: string; email?: string | null };
  navigation: PortalNavigationItem[];
}) {
  const pathname = usePathname();
  const currentPath = pathname ?? "/";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const activeItem = navigation.find((item) => currentPath === item.href || currentPath.startsWith(item.href + "/"));
  const sections = Array.from(new Set(navigation.map((item) => item.section)));
  const initials = user.displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "EM";

  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const syncViewport = () => {
      setIsCompact(media.matches);
      setMobileOpen(false);
    };
    syncViewport();
    media.addEventListener("change", syncViewport);
    return () => media.removeEventListener("change", syncViewport);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [currentPath]);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <ToastProvider>
      <div className={"portal-shell" + (sidebarCollapsed ? " portal-shell-sidebar-collapsed" : "")}>
        <aside
          className={"portal-sidebar" + (isCompact && mobileOpen ? " portal-sidebar-open" : "")}
          id="portal-navigation"
          aria-hidden={isCompact ? !mobileOpen : sidebarCollapsed}
        >
          <Link href={navigation[0]?.href ?? "/national"} className="portal-brand" aria-label="EduMonitor Kenya home">
            <span className="portal-brand-mark" aria-hidden="true">EM</span>
            <span className="portal-brand-copy"><strong>EduMonitor</strong><small>Kenya · Government portal</small></span>
          </Link>

          <div className="portal-sidebar-label">WORKSPACE</div>
          <nav className="portal-nav" aria-label="Government modules">
            {sections.map((section) => (
              <div className="portal-nav-section" key={section}>
                <p className="portal-nav-heading">{section}</p>
                {navigation.filter((item) => item.section === section).map((item) => {
                  const Icon = ICONS[item.icon];
                  const active = activeItem?.href === item.href;
                  return (
                    <Link className={"portal-nav-link" + (active ? " is-active" : "")} href={item.href} key={item.href} aria-current={active ? "page" : undefined}>
                      <Icon size={18} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                      <span>{item.label}</span>
                      {active && <ChevronRight className="portal-nav-current" size={16} aria-hidden="true" />}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="portal-sidebar-bottom">
            <div className="portal-account-card">
              <span className="portal-avatar" aria-hidden="true">{initials}</span>
              <span className="portal-account-copy"><strong>{user.displayName}</strong><small>{user.email ?? "Government account"}</small></span>
            </div>
            <SignOutButton />
            <p className="portal-sidebar-footnote">Education monitoring · Kenya</p>
          </div>
        </aside>

        {isCompact && mobileOpen && <button className="portal-mobile-backdrop" type="button" aria-label="Close navigation menu" onClick={() => setMobileOpen(false)} />}

        <div className="portal-main">
          <header className="portal-topbar">
            <div className="portal-topbar-leading">
              <button
                className="portal-menu-button"
                type="button"
                aria-label={isCompact
                  ? mobileOpen ? "Close navigation" : "Open navigation"
                  : sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={isCompact ? mobileOpen : !sidebarCollapsed}
                aria-controls="portal-navigation"
                onClick={() => isCompact ? setMobileOpen((open) => !open) : setSidebarCollapsed((collapsed) => !collapsed)}
              >
                {(isCompact ? mobileOpen : !sidebarCollapsed) ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
              </button>
              <div className="portal-page-context"><span>Government workspace</span><strong>{activeItem?.label ?? "EduMonitor Kenya"}</strong></div>
            </div>
            <div className="portal-topbar-meta"><span className="portal-session-indicator"><i aria-hidden="true" /> Secure session</span><span className="portal-topbar-name">{user.displayName}</span></div>
          </header>
          <div className="portal-content">{children}</div>
          <footer className="portal-footer"><span>EduMonitor Kenya</span><span>National education monitoring platform</span></footer>
        </div>
      </div>
    </ToastProvider>
  );
}
