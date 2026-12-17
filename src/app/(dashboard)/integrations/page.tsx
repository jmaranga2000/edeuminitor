import type { Metadata } from "next";
import { IntegrationManagementScreen } from "@/components/integrations/integration-management-screen";

export const metadata: Metadata = { title: "School Integrations | EduMonitor Kenya" };

export default function IntegrationsPage() {
  return <IntegrationManagementScreen />;
}
