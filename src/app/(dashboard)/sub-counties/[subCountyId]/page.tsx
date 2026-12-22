import type { Metadata } from "next";
import { GeographyDetailWorkspace } from "@/components/dashboard/geography-detail-workspace";

export const metadata: Metadata = { title: "Sub-county profile | EduMonitor Kenya" };

export default async function SubCountyDetailPage({ params }: { params: Promise<{ subCountyId: string }> }) {
  const { subCountyId } = await params;
  return <GeographyDetailWorkspace level="SUB_COUNTY" id={subCountyId} />;
}
