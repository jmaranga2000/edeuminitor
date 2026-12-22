import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { PwaInstallButton } from "@/components/pwa/pwa-components";
import { PublicMobileNav } from "@/components/public-site/mobile-nav";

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
      <div className="public-government-bar"><div><span className="public-flag-mark" aria-hidden="true"><i /><i /><i /></span><span>Government of Kenya</span><span className="public-government-divider">·</span><span>Ministry of Education</span></div><span className="public-government-service">National education monitoring</span></div>
      <div className="public-header-inner">
        <Link className="public-brand" href="/" aria-label="Ministry of Education EduMonitor home">
          <Image className="public-brand-logo" src="/education.png" alt="" width={510} height={103} priority />
        </Link>
        <nav className="public-desktop-nav" aria-label="Main navigation">
          {links.map((link) => <Link href={link.href} key={link.href}>{link.label}</Link>)}
        </nav>
        <div className="public-header-actions"><PwaInstallButton /><Link className="public-login-link" href="/login">Government portal sign in <ArrowUpRight size={15} /></Link></div>
        <PublicMobileNav links={links} />
      </div>
    </header>
  );
}

export function PublicFooter() {
  const email = process.env.PUBLIC_CONTACT_EMAIL?.trim();
  const phone = process.env.PUBLIC_CONTACT_PHONE?.trim();
  return (
    <footer className="public-footer">
      <div className="public-footer-inner">
        <div className="public-footer-main">
          <section className="public-footer-brand" aria-label="About EduMonitor">
            <Link className="public-footer-logo" href="/" aria-label="Ministry of Education EduMonitor home">
              <Image src="/education.png" alt="Ministry of Education, Republic of Kenya" width={510} height={103} />
            </Link>
            <p>Kenya’s national education monitoring and reporting platform, supporting planning and oversight across the education sector.</p>
            <span className="public-footer-service"><i aria-hidden="true" /> Government of Kenya · Ministry of Education</span>
          </section>
          <nav className="public-footer-column" aria-label="Platform links">
            <h2>Platform</h2>
            <Link href="/about">About EduMonitor</Link>
            <Link href="/schools/register">School registration</Link>
            <Link href="/schools/integration-guide">Integration guide</Link>
          </nav>
          <nav className="public-footer-column" aria-label="Developer resources">
            <h2>Resources</h2>
            <Link href="/developers">Developer centre</Link>
            <Link href="/developers/api">API reference</Link>
            <Link href="/help">Help centre</Link>
          </nav>
          <nav className="public-footer-column" aria-label="Account links">
            <h2>Account access</h2>
            <Link href="/login">Government portal sign in</Link>
            <Link href="/developers/login">Developer sign in</Link>
            <Link href="/developers/signup">Create developer account</Link>
          </nav>
          <section className="public-footer-column public-footer-contact" aria-label="Contact and support">
            <h2>Contact &amp; support</h2>
            <p>For access or integration assistance, contact the platform support team.</p>
            {email && <a href={`mailto:${email}`}>{email}</a>}
            {phone && <a href={`tel:${phone.replace(/\s+/g, "")}`}>{phone}</a>}
            {!email && !phone && <Link href="/help">Send a support request</Link>}
          </section>
        </div>
        <div className="public-footer-bottom">
          <span>© {new Date().getFullYear()} EduMonitor Kenya</span>
          <span>Ministry of Education · Republic of Kenya</span>
          <span className="public-footer-bottom-note">National education monitoring and reporting</span>
        </div>
      </div>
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
