import type { Metadata } from "next";
import { DataModuleView } from "@/components/dashboard/data-module-view";

export const metadata: Metadata = { title: "Students | EduMonitor Kenya" };

export default function StudentsPage() {
  return <DataModuleView
    title="Students"
    description="Review aggregate learner enrollment reports submitted by integrated schools. This national view contains counts and grade groupings, not identifiable learner records."
    endpoint="/api/v1/admin/enrollment/snapshots"
    columns={[
      { key: "schoolName", label: "School" },
      { key: "asOfDate", label: "As of", format: "date" },
      { key: "academicYearId", label: "Academic year" },
      { key: "totalEnrolledCount", label: "Enrolled learners", format: "number" },
      { key: "grades", label: "Learners by grade", format: "grades" },
      { key: "status", label: "Status", format: "status" },
      { key: "sourceSystem", label: "Source" },
    ]}
    emptyMessage="No learner enrollment snapshots have been received for your assigned scope. Confirm the school is approved and run EduCBE sync."
  />;
}
