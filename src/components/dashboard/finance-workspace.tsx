"use client";

import { useState } from "react";
import { DataModuleView, type DataModuleColumn } from "@/components/dashboard/data-module-view";

const summaryColumns: DataModuleColumn[] = [
  { key: "schoolName", label: "School" },
  { key: "periodStart", label: "Period start", format: "date" },
  { key: "periodEnd", label: "Period end", format: "date" },
  { key: "currency", label: "Currency" },
  { key: "expectedAmount", label: "Expected", format: "number" },
  { key: "confirmedCollectionsAmount", label: "Collections", format: "number" },
  { key: "outstandingAmount", label: "Outstanding", format: "number" },
  { key: "dataStatus", label: "Data status", format: "status" },
];

const transactionColumns: DataModuleColumn[] = [
  { key: "schoolName", label: "School" },
  { key: "occurredAt", label: "Date", format: "date" },
  { key: "transactionType", label: "Type", format: "status" },
  { key: "paymentChannel", label: "Channel" },
  { key: "currency", label: "Currency" },
  { key: "amount", label: "Amount", format: "number" },
  { key: "status", label: "Status", format: "status" },
];

const reconciliationColumns: DataModuleColumn[] = [
  { key: "schoolName", label: "School" },
  { key: "reconciliationDate", label: "Date", format: "date" },
  { key: "currency", label: "Currency" },
  { key: "expectedAmount", label: "Expected", format: "number" },
  { key: "actualAmount", label: "Actual", format: "number" },
  { key: "differenceAmount", label: "Difference", format: "number" },
  { key: "status", label: "Status", format: "status" },
];

const views = {
  summaries: { label: "Summaries", title: "Finance summaries", endpoint: "/api/v1/admin/finance/summaries", columns: summaryColumns, description: "Review period-based school finance reports. Amounts are shown in the currency reported by each school." },
  transactions: { label: "Transactions", title: "Finance transactions", endpoint: "/api/v1/admin/finance/transactions", columns: transactionColumns, description: "Review reported collections and transaction events. Student reference hashes are not exposed in this view." },
  reconciliations: { label: "Reconciliations", title: "Finance reconciliations", endpoint: "/api/v1/admin/finance/reconciliation", columns: reconciliationColumns, description: "Review reconciliation records available to your account." },
} as const;

type ViewKey = keyof typeof views;

export function FinanceWorkspace() {
  const [view, setView] = useState<ViewKey>("summaries");
  const active = views[view];
  return (
    <div>
      <div className="workspace-page workspace-subheading">
        <div>
          <p className="eyebrow">FINANCE MONITORING</p>
          <h1>Finance</h1>
          <p className="workspace-description">Inspect school financial reporting, transaction activity, and reconciliation records.</p>
        </div>
        <div className="button-tabs" role="tablist" aria-label="Finance dataset">
          {(Object.keys(views) as ViewKey[]).map((key) => <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => setView(key)}>{views[key].label}</button>)}
        </div>
      </div>
      <DataModuleView key={view} title={active.title} description={active.description} endpoint={active.endpoint} columns={active.columns} />
    </div>
  );
}
