import type { Metadata } from "next";
import { SchoolDetailWorkspace } from "@/components/schools/school-detail-workspace";

export const metadata: Metadata = { title: "School details | EduMonitor Kenya" };

export default async function SchoolDetailPage({ params }: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await params;
  return <SchoolDetailWorkspace id={schoolId} />;
}
