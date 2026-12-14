import type { Metadata } from "next";
import { SchoolRegistryScreen } from "@/components/schools/school-registry-screen";

export const metadata: Metadata = { title: "School Registry | EduMonitor Kenya" };

export default function SchoolsPage() {
  return <SchoolRegistryScreen />;
}
