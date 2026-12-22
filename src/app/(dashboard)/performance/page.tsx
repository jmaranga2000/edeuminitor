import type { Metadata } from "next";
import { PerformanceWorkspace } from "@/components/dashboard/performance-workspace";

export const metadata: Metadata = { title: "Performance | EduMonitor Kenya" };

export default function PerformancePage() {
  return <PerformanceWorkspace />;
}
