import type { Metadata } from "next";
import { GeographyDetailWorkspace } from "@/components/dashboard/geography-detail-workspace";

export const metadata: Metadata = { title: "Ward profile | EduMonitor Kenya" };

export default async function WardDetailPage({ params }: { params: Promise<{ wardId: string }> }) {
  const { wardId } = await params;
  return <GeographyDetailWorkspace level="WARD" id={wardId} />;
}
