import type { Metadata } from "next";
import { FinanceWorkspace } from "@/components/dashboard/finance-workspace";

export const metadata: Metadata = { title: "Finance | EduMonitor Kenya" };

export default function FinancePage() {
  return <FinanceWorkspace />;
}
