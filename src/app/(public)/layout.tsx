import type { ReactNode } from "react";
import { PublicPageFrame } from "@/components/public-site/public-shell";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return <PublicPageFrame>{children}</PublicPageFrame>;
}
