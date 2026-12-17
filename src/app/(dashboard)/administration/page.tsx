import type { Metadata } from "next";
import { DataModuleView } from "@/components/dashboard/data-module-view";

export const metadata: Metadata = { title: "Administration | EduMonitor Kenya" };

export default function AdministrationPage() {
  return <DataModuleView title="Government users" description="Review government accounts visible to your role. User provisioning and access changes remain protected by the users.manage permission." endpoint="/api/v1/admin/users" paginated={false} columns={[
    { key: "displayName", label: "Name" },
    { key: "email", label: "Email" },
    { key: "status", label: "Status", format: "status" },
    { key: "roleCodes", label: "Roles", format: "list" },
    { key: "lastAuthenticatedAt", label: "Last sign-in", format: "date" },
  ]} emptyMessage="No government users are available in your scope." />;
}
