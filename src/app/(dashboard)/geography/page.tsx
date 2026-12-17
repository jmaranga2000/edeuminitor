import type { Metadata } from "next";
import { GeographyBrowser } from "@/components/geography/geography-browser";

export const metadata: Metadata = { title: "Geography | EduMonitor Kenya" };

export default function GeographyPage() {
  return <GeographyBrowser />;
}
