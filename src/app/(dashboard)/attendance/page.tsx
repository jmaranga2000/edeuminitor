import type { Metadata } from "next";
import { AttendanceWorkspace } from "@/components/dashboard/attendance-workspace";

export const metadata: Metadata = { title: "Attendance | EduMonitor Kenya" };

export default function AttendancePage() {
  return <AttendanceWorkspace />;
}
