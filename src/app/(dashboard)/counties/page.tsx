import type { Metadata } from "next";
import { DataModuleView } from "@/components/dashboard/data-module-view";

export const metadata: Metadata = { title: "Counties | EduMonitor Kenya" };

export default function CountiesPage() {
  return <DataModuleView title="Counties" description="Browse the active county records in the approved reference geography." endpoint="/api/v1/geo/counties" paginated={false} columns={[
    { key: "name", label: "County" },
    { key: "code", label: "Code" },
  ]} emptyMessage="The approved county dataset has not been imported yet." />;
}
