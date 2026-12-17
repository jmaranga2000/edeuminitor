import type { Metadata } from "next";
import { SubCountyDirectory } from "@/components/dashboard/sub-county-directory";

export const metadata: Metadata = { title: "Sub-counties | EduMonitor Kenya" };

export default function SubCountiesPage() {
  return <SubCountyDirectory />;
}
