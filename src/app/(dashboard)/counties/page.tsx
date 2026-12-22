import type { Metadata } from "next";
import { CountyDirectory } from "@/components/dashboard/county-directory";

export const metadata: Metadata = { title: "Counties | EduMonitor Kenya" };

export default function CountiesPage() {
  return <CountyDirectory />;
}
