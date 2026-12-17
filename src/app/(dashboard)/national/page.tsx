import type { Metadata } from "next";
import { MetricsDashboard } from "@/components/dashboard/metrics-dashboard";

export const metadata: Metadata = { title: "National overview | EduMonitor Kenya" };

const metrics = [
  { label: "School records", endpoint: "/api/v1/registry/schools?page=1&pageSize=1", description: "Schools visible in your assigned scope.", href: "/schools" },
  { label: "Counties", endpoint: "/api/v1/geo/counties", description: "Active counties in the reference geography.", href: "/counties" },
  { label: "Attendance reports", endpoint: "/api/v1/admin/attendance/students?page=1&pageSize=1", description: "Student attendance records available to review.", href: "/attendance" },
  { label: "Enrollment snapshots", endpoint: "/api/v1/admin/enrollment/snapshots?page=1&pageSize=1", description: "Enrollment snapshots received from schools.", href: "/enrollment" },
];

export default function NationalPage() {
  return <MetricsDashboard title="National overview" description="A live view of the education records visible to your government account. Restricted datasets are identified separately from datasets with no records." metrics={metrics} />;
}
