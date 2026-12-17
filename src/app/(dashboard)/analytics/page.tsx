import type { Metadata } from "next";
import { MetricsDashboard } from "@/components/dashboard/metrics-dashboard";

export const metadata: Metadata = { title: "Analytics | EduMonitor Kenya" };

const metrics = [
  { label: "Enrollment snapshots", endpoint: "/api/v1/admin/enrollment/snapshots?page=1&pageSize=1", description: "School enrollment submissions available for analysis.", href: "/enrollment" },
  { label: "Attendance records", endpoint: "/api/v1/admin/attendance/students?page=1&pageSize=1", description: "Student attendance submissions available for analysis.", href: "/attendance" },
  { label: "Staff snapshots", endpoint: "/api/v1/admin/staff/snapshots?page=1&pageSize=1", description: "Staff records available for analysis.", href: "/staff" },
  { label: "Finance summaries", endpoint: "/api/v1/admin/finance/summaries?page=1&pageSize=1", description: "Financial summaries available for analysis.", href: "/finance" },
];

export default function AnalyticsPage() {
  return <MetricsDashboard title="Analytics" description="Review the coverage of current reporting datasets. Counts reflect visible source records; trend comparisons and downloadable aggregate reports are not shown until those reporting endpoints are available." metrics={metrics} />;
}
