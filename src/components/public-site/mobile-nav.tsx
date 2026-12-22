"use client";

import Link from "next/link";
import { useRef } from "react";

type NavigationLink = { href: string; label: string };

export function PublicMobileNav({ links }: { links: NavigationLink[] }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const closeMenu = () => {
    if (menu.current) menu.current.open = false;
  };

  return (
    <details className="public-mobile-nav" ref={menu}>
      <summary aria-label="Open navigation"><span /><span /><span /></summary>
      <nav aria-label="Mobile navigation">
        {links.map((link) => <Link href={link.href} key={link.href} onClick={closeMenu}>{link.label}</Link>)}
        <Link href="/login" onClick={closeMenu}>Government portal sign in</Link>
      </nav>
    </details>
  );
}
