import type { Metadata } from "next";
import { GeographyDetailWorkspace } from "@/components/dashboard/geography-detail-workspace";

export const metadata: Metadata = { title: "County profile | EduMonitor Kenya" };

export default async function CountyDetailPage({ params }: { params: Promise<{ countyId: string }> }) {
  const { countyId } = await params;
  return <GeographyDetailWorkspace level="COUNTY" id={countyId} />;
}
