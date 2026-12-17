import type { Metadata } from "next";
import { DataModuleView } from "@/components/dashboard/data-module-view";

export const metadata: Metadata = { title: "Staff | EduMonitor Kenya" };

export default function StaffPage() {
  return <DataModuleView title="Staff records" description="Review staff snapshots and reporting status received from schools." endpoint="/api/v1/admin/staff/snapshots" columns={[
    { key: "schoolName", label: "School" },
    { key: "asOfDate", label: "As of", format: "date" },
    { key: "academicYearId", label: "Academic year" },
    { key: "status", label: "Status", format: "status" },
    { key: "sourceSystem", label: "Source" },
  ]} />;
}
