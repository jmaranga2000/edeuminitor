import type { Metadata } from "next";
import { DataModuleView } from "@/components/dashboard/data-module-view";

export const metadata: Metadata = { title: "Enrollment | EduMonitor Kenya" };

export default function EnrollmentPage() {
  return <DataModuleView title="Enrollment" description="Review enrollment snapshots received from integrated schools, limited to your assigned geographic scope." endpoint="/api/v1/admin/enrollment/snapshots" columns={[
    { key: "schoolName", label: "School" },
    { key: "asOfDate", label: "As of", format: "date" },
    { key: "academicYearId", label: "Academic year" },
    { key: "totalEnrolledCount", label: "Enrolled", format: "number" },
    { key: "status", label: "Status", format: "status" },
    { key: "sourceSystem", label: "Source" },
  ]} />;
}
