import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Manrope } from "next/font/google";
import "./globals.css";

const manrope = Manrope({ subsets: ["latin"], display: "swap", variable: "--font-manrope" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://edumonitor.digidwel.com"),
  title: { default: "EduMonitor Kenya", template: "%s | EduMonitor Kenya" },
  description: "National education monitoring and reporting for informed planning and oversight.",
  applicationName: "EduMonitor Kenya",
  openGraph: {
    type: "website",
    locale: "en_KE",
    siteName: "EduMonitor Kenya",
    title: "EduMonitor Kenya",
    description: "National education monitoring and reporting for informed planning and oversight.",
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en"><body className={manrope.variable}>{children}</body></html>;
}
