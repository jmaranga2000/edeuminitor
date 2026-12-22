import Link from "next/link";
import { ArrowUpRight, BookOpenCheck, Landmark } from "lucide-react";

const links = [
  { href: "/about", label: "About" },
  { href: "/schools/register", label: "Register a school" },
  { href: "/schools/integration-guide", label: "Integration guide" },
  { href: "/developers", label: "Developers" },
  { href: "/help", label: "Help" },
];

export function PublicHeader() {
  return (
    <header className="public-header">
      <div className="public-header-inner">
        <Link className="public-brand" href="/" aria-label="EduMonitor Kenya home">
          <span className="public-brand-icon"><Landmark size={21} strokeWidth={2.4} /></span>
          <span><strong>EduMonitor</strong><small>Kenya · Education insights</small></span>
        </Link>
        <nav className="public-desktop-nav" aria-label="Main navigation">
          {links.map((link) => <Link href={link.href} key={link.href}>{link.label}</Link>)}
        </nav>
        <Link className="public-login-link" href="/login">Portal sign in <ArrowUpRight size={15} /></Link>
        <details className="public-mobile-nav">
          <summary aria-label="Open navigation"><span /><span /><span /></summary>
          <nav aria-label="Mobile navigation">
            {links.map((link) => <Link href={link.href} key={link.href}>{link.label}</Link>)}
            <Link href="/login">Portal sign in</Link>
          </nav>
        </details>
      </div>
    </header>
  );
}

export function PublicFooter() {
  const email = process.env.PUBLIC_CONTACT_EMAIL?.trim();
  const phone = process.env.PUBLIC_CONTACT_PHONE?.trim();
  return (
    <footer className="public-footer">
      <div className="public-footer-main">
        <div className="public-footer-brand">
          <span className="public-brand-icon"><BookOpenCheck size={20} /></span>
          <div><strong>EduMonitor Kenya</strong><p>Education information for better public planning.</p></div>
        </div>
        <div className="public-footer-links">
          <div><strong>Platform</strong><Link href="/about">About EduMonitor</Link><Link href="/schools/register">School registration</Link><Link href="/schools/integration-guide">Integrations</Link></div>
          <div><strong>Resources</strong><Link href="/developers">Developers</Link><Link href="/developers/api">API reference</Link><Link href="/help">Help centre</Link></div>
          {(email || phone) && <div><strong>Contact</strong>{email && <a href={`mailto:${email}`}>{email}</a>}{phone && <a href={`tel:${phone.replace(/\s+/g, "")}`}>{phone}</a>}</div>}
        </div>
      </div>
      <div className="public-footer-bottom"><span>© {new Date().getFullYear()} EduMonitor Kenya</span><span>Public education monitoring and reporting</span></div>
    </footer>
  );
}

export function PublicPageFrame({ children }: { children: React.ReactNode }) {
  return <div className="public-site"><PublicHeader /><main className="public-main">{children}</main><PublicFooter /></div>;
}

export function PublicEyebrow({ children }: { children: React.ReactNode }) {
  return <p className="public-eyebrow">{children}</p>;
}

export function PageIntro({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="public-page-intro"><PublicEyebrow>{eyebrow}</PublicEyebrow><h1>{title}</h1><p>{description}</p></div>;
}
