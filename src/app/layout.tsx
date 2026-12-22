import type { Metadata } from "next";
import type { ReactNode } from "react";
import type { Viewport } from "next";
import { Geist } from "next/font/google";
import { PwaServiceWorkerRegistration } from "@/components/pwa/pwa-components";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], display: "swap", variable: "--font-geist" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://edumonitor.digidwel.com"),
  title: { default: "EduMonitor Kenya", template: "%s | EduMonitor Kenya" },
  description: "National education monitoring and reporting for informed planning and oversight.",
  applicationName: "EduMonitor Kenya",
  icons: {
    icon: "/icons/edumonitor-192.png",
    shortcut: "/icons/edumonitor-192.png",
    apple: "/icons/edumonitor-180.png",
  },
  appleWebApp: {
    capable: true,
    title: "EduMonitor",
    statusBarStyle: "default",
  },
  openGraph: {
    type: "website",
    locale: "en_KE",
    siteName: "EduMonitor Kenya",
    title: "EduMonitor Kenya",
    description: "National education monitoring and reporting for informed planning and oversight.",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b4f7f",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en"><body className={geist.variable}><PwaServiceWorkerRegistration />{children}</body></html>;
}
