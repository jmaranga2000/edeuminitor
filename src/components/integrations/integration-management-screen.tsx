"use client";

import { sessionFetch } from "@/lib/session-fetch";
import { useToast } from "@/components/ui/toast";
import {
  CreateIntegrationSchema,
  CreateWebhookSchema,
  IntegrationDashboardSchema,
  IntegrationSchoolSearchResultsSchema,
  type IntegrationDashboardItem,
  type IntegrationSchoolOption,
} from "../../shared/contracts/index";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

type Notice = { kind: "auth" | "error"; message: string } | null;
type OneTimeSecret = { title: string; value: string; identifier: string | null } | null;

const INTEGRATION_SCOPES = [
  ["school.profile.write", "School profile and location"],
  ["attendance.write", "Attendance submissions"],
  ["enrollment.write", "Enrollment updates"],
  ["staff.write", "Staff updates"],
  ["finance.write", "Finance summaries"],
  ["finance.transactions.write", "Finance transactions"],
] as const;

function responseMessage(value: unknown): string {
  if (typeof value !== "object" || value === null) return "The request could not be completed.";
  if ("message" in value) {
    const message = value.message;
    return Array.isArray(message) ? message.join(" ") : String(message);
  }
  if ("error" in value && typeof value.error === "string") return value.error;
  return "The request could not be completed.";
}

async function responseBody(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function dateLabel(value: string | null): string {
  if (!value) return "No activity";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function statusClass(value: string): string {
  return "status-pill status-" + value.toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function IntegrationManagementScreen() {
  const { toast } = useToast();
  const [integrations, setIntegrations] = useState<IntegrationDashboardItem[]>([]);
  const [schools, setSchools] = useState<IntegrationSchoolOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [oneTimeSecret, setOneTimeSecret] = useState<OneTimeSecret>(null);
  const [schoolSearch, setSchoolSearch] = useState("");
  const [schoolSearchDone, setSchoolSearchDone] = useState(false);
  const [selectedSchoolId, setSelectedSchoolId] = useState("");
  const [systemCode, setSystemCode] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const requestSequence = useRef(0);

  const loadIntegrations = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setNotice(null);
    try {
      const response = await sessionFetch("/api/v1/admin/integrations", { cache: "no-store" });
      if (requestId !== requestSequence.current) return;
      if (response.status === 401 || response.status === 403) {
        setIntegrations([]);
        setNotice({ kind: "auth", message: "A government account with integrations.read and an assigned geographic scope is required." });
        return;
      }
      const body = await responseBody(response);
      if (requestId !== requestSequence.current) return;
      if (!response.ok) throw new Error(responseMessage(body));
      const parsed = IntegrationDashboardSchema.safeParse(body);
      if (!parsed.success) throw new Error("The integration API returned an invalid response.");
      setIntegrations(parsed.data);
    } catch (error: unknown) {
      if (requestId === requestSequence.current) {
        setIntegrations([]);
        setNotice({ kind: "error", message: error instanceof Error ? error.message : "The integration service is unavailable." });
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIntegrations();
  }, [loadIntegrations]);

  useEffect(() => {
    let cancelled = false;
    void sessionFetch("/api/v1/auth/session", { cache: "no-store" })
      .then(async (response) => {
        const body = await responseBody(response);
        if (!response.ok) throw new Error(responseMessage(body));
        const principal = isRecord(body) && isRecord(body.principal) ? body.principal : null;
        const permissions = principal && Array.isArray(principal.permissions)
          ? principal.permissions.filter((permission): permission is string => typeof permission === "string")
          : null;
        if (!permissions) throw new Error("The session response did not include permission information.");
        if (!cancelled) setCanManage(permissions.includes("integrations.manage"));
      })
      .catch((error: unknown) => {
        if (!cancelled) setNotice({ kind: "error", message: error instanceof Error ? error.message : "The session permissions could not be loaded." });
      })
      .finally(() => {
        if (!cancelled) setPermissionsLoaded(true);
      });
    return () => { cancelled = true; };
  }, []);

  async function searchEligibleSchools(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setNotice(null);
    setSchools([]);
    setSelectedSchoolId("");
    setSchoolSearchDone(false);
    const query = schoolSearch.trim();
    if (query.length < 2) {
      setNotice({ kind: "error", message: "Enter at least two characters to find an active, approved school." });
      return;
    }
    try {
      const response = await sessionFetch("/api/v1/admin/integrations/schools?search=" + encodeURIComponent(query), { cache: "no-store" });
      const body = await responseBody(response);
      if (!response.ok) throw new Error(responseMessage(body));
      const parsed = IntegrationSchoolSearchResultsSchema.safeParse(body);
      if (!parsed.success) throw new Error("The school search returned an invalid response.");
      setSchools(parsed.data);
      setSchoolSearchDone(true);
    } catch (error: unknown) {
      setNotice({ kind: "error", message: error instanceof Error ? error.message : "Eligible schools could not be loaded." });
    }
  }

  async function runAction(path: string, label: string, body?: unknown, actionId = path): Promise<boolean> {
    setNotice(null);
    setBusyId(actionId);
    try {
      const response = await sessionFetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const result = await responseBody(response);
      if (!response.ok) throw new Error(responseMessage(result));
      if (isRecord(result)) {
        const clientSecret = typeof result.clientSecret === "string" ? result.clientSecret : null;
        const webhookSecret = typeof result.secret === "string" ? result.secret : null;
        const value = clientSecret ?? webhookSecret;
        if (value) {
          setOneTimeSecret({
            title: clientSecret ? "School client secret" : "Callback signing secret",
            value,
            identifier: typeof result.clientId === "string" ? result.clientId : null,
          });
        }
      }
      await loadIntegrations();
      toast({ tone: "success", title: label + " completed", description: "The integration workspace reflects the saved change." });
      return true;
    } catch (error: unknown) {
      setNotice({ kind: "error", message: error instanceof Error ? error.message : label + " failed." });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function provisionIntegration(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed = CreateIntegrationSchema.safeParse({
      schoolId: selectedSchoolId,
      systemCode,
      scopes,
    });
    if (!parsed.success) {
      setNotice({ kind: "error", message: parsed.error.issues.map((issue) => issue.message).join(" ") });
      return;
    }
    const succeeded = await runAction("/api/v1/admin/integrations", "Provisioning", parsed.data, "provision");
    if (succeeded) {
      setSelectedSchoolId("");
      setSystemCode("");
      setScopes([]);
      setSchools([]);
      setSchoolSearchDone(false);
    }
  }

  async function registerCallback(event: FormEvent<HTMLFormElement>, integration: IntegrationDashboardItem): Promise<void> {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const parsed = CreateWebhookSchema.safeParse({
      endpointUrl: String(form.get("endpointUrl") ?? "").trim(),
      subscribedEvents: String(form.get("subscribedEvents") ?? "").split(",").map((item) => item.trim()).filter(Boolean),
    });
    if (!parsed.success) {
      setNotice({ kind: "error", message: parsed.error.issues.map((issue) => issue.message).join(" ") });
      return;
    }
    const succeeded = await runAction(
      "/api/v1/admin/integrations/" + integration.id + "/webhooks",
      "Callback registration",
      parsed.data,
      integration.id,
    );
    if (succeeded) formElement.reset();
  }

  function toggleScope(scope: string, checked: boolean): void {
    setScopes((current) => checked ? [...current, scope] : current.filter((value) => value !== scope));
  }

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">INTEGRATION OPERATIONS</p>
          <h1>School integrations</h1>
          <p className="workspace-description">Provision school-specific credentials, approve and rotate clients, and manage verified callback endpoints.</p>
        </div>
        <button className="secondary-button" type="button" onClick={() => void loadIntegrations()} disabled={loading}>Refresh</button>
      </header>

      {notice && (
        <div className={notice.kind === "auth" ? "notice notice-neutral" : "notice notice-error"} role="status">
          <strong>{notice.kind === "auth" ? "Access is protected" : "Integration request failed"}</strong>
          <span>{notice.message}</span>
        </div>
      )}

      {oneTimeSecret && (
        <section className="one-time-secret" aria-label="One-time secret" role="alert">
          <div>
            <strong>{oneTimeSecret.title} — copy and store it now</strong>
            <p>This secret is shown once and cannot be retrieved later.</p>
            {oneTimeSecret.identifier && <p>Client ID: <code>{oneTimeSecret.identifier}</code></p>}
            <code className="secret-value">{oneTimeSecret.value}</code>
          </div>
          <button className="secondary-button" type="button" onClick={() => setOneTimeSecret(null)}>Dismiss</button>
        </section>
      )}

      {permissionsLoaded && !canManage && notice?.kind !== "error" && (
        <div className="notice notice-neutral" role="status">
          <strong>View-only access</strong>
          <span>Your account can view scoped integration status but does not have integrations.manage.</span>
        </div>
      )}

      {canManage && <section className="integration-provision-card" aria-labelledby="integration-provision-title">
        <h2 id="integration-provision-title">Provision an integration</h2>
        <p>Only active, approved schools within your assigned geography can be selected. New credentials remain pending until separately approved.</p>
        <form className="school-lookup" onSubmit={(event) => void searchEligibleSchools(event)}>
          <label htmlFor="integration-school-search">Find school by name or official code</label>
          <div className="lookup-controls">
            <input id="integration-school-search" value={schoolSearch} onChange={(event) => setSchoolSearch(event.target.value)} minLength={2} maxLength={160} required />
            <button className="secondary-button" type="submit">Find schools</button>
          </div>
        </form>

        {schoolSearchDone && schools.length === 0 && <p className="integration-empty">No active, approved schools matched within your assigned geography.</p>}
        {schools.length > 0 && (
          <fieldset className="eligible-schools">
            <legend>Choose a school</legend>
            {schools.map((school) => (
              <label className="eligible-school-option" key={school.id}>
                <input type="radio" name="integration-school" value={school.id} checked={selectedSchoolId === school.id} onChange={() => setSelectedSchoolId(school.id)} />
                <span><strong>{school.name}</strong><small>{school.officialCode ?? "No official code"} · {school.countyName ?? "County not recorded"}</small></span>
              </label>
            ))}
          </fieldset>
        )}

        <form className="integration-create-form" onSubmit={(event) => void provisionIntegration(event)}>
          <label>System code<input value={systemCode} onChange={(event) => setSystemCode(event.target.value.toUpperCase())} placeholder="SCHOOL_SYSTEM" minLength={2} maxLength={40} required /></label>
          <fieldset className="scope-options">
            <legend>Requested scopes</legend>
            {INTEGRATION_SCOPES.map(([value, label]) => (
              <label className="checkbox-label" key={value}>
                <input type="checkbox" checked={scopes.includes(value)} onChange={(event) => toggleScope(value, event.target.checked)} />
                {label}
              </label>
            ))}
          </fieldset>
          <button className="primary-button" type="submit" disabled={busyId !== null || !selectedSchoolId || scopes.length === 0}>
            {busyId === "provision" ? "Provisioning…" : "Create pending integration"}
          </button>
        </form>
      </section>}

      <section className="registry-card integration-list-card" aria-label="Integration records">
        <div className="registry-card-heading">
          <div><h2>Registered integrations</h2><p>Secrets are never included in this listing.</p></div>
          <span className="record-count">{loading ? "Loading…" : integrations.length + " shown"}</span>
        </div>
        <div className="table-scroll">
          <table className="registry-table integration-table">
            <thead><tr><th>Integration</th><th>Scopes</th><th>Authentication</th><th>Sync health</th><th>Callbacks and actions</th></tr></thead>
            <tbody>
              {integrations.map((integration) => (
                <tr key={integration.id}>
                  <td>
                    <strong>{integration.schoolName}</strong>
                    <span className="table-subtext">{integration.systemCode} · {integration.id}</span>
                    <span className="table-subtext">School: {integration.schoolApprovalStatus.replaceAll("_", " ")} · {integration.schoolStatus.replaceAll("_", " ")}</span>
                    <span className={statusClass(integration.status)}>{integration.status.replaceAll("_", " ")}</span>
                  </td>
                  <td>{integration.scopes.map((scope) => <span className="scope-chip" key={scope}>{scope}</span>)}</td>
                  <td>{dateLabel(integration.lastAuthenticatedAt)}</td>
                  <td>
                    <span className={statusClass(integration.healthStatus)}>{integration.healthStatus}</span>
                    <span className="table-subtext">Health checked: {dateLabel(integration.lastHealthCheckedAt)}</span>
                    <span className="table-subtext">Last sync: {integration.lastSyncStatus ?? "No sync"}{integration.lastSyncAt ? " · " + dateLabel(integration.lastSyncAt) : ""}</span>
                    {integration.lastSyncAccepted !== null && <span className="table-subtext">Accepted {integration.lastSyncAccepted} · rejected {integration.lastSyncRejected}</span>}
                    {integration.healthErrorSummary && <span className="table-subtext">{integration.healthErrorSummary}</span>}
                  </td>
                  <td>
                    {canManage && <div className="integration-actions">
                      {integration.status === "PENDING_APPROVAL" && integration.schoolStatus === "ACTIVE" && integration.schoolApprovalStatus === "APPROVED" && (
                        <button className="primary-button" type="button" disabled={busyId !== null} onClick={() => void runAction("/api/v1/admin/integrations/" + integration.id + "/approve", "Approval", undefined, integration.id)}>Approve</button>
                      )}
                      {integration.status === "PENDING_APPROVAL" && (integration.schoolStatus !== "ACTIVE" || integration.schoolApprovalStatus !== "APPROVED") && (
                        <span className="table-subtext" role="status">Waiting for school registry approval</span>
                      )}
                      {integration.status !== "REVOKED" && (
                        <button className="secondary-button" type="button" disabled={busyId !== null} onClick={() => void runAction("/api/v1/admin/integrations/" + integration.id + "/rotate", "Credential rotation", undefined, integration.id)}>Rotate credential</button>
                      )}
                      {integration.status !== "REVOKED" && (
                        <button className="danger-button" type="button" disabled={busyId !== null} onClick={() => {
                          if (window.confirm("Revoke this integration? New access tokens will be denied immediately.")) {
                            void runAction("/api/v1/admin/integrations/" + integration.id + "/revoke", "Revocation", undefined, integration.id);
                          }
                        }}>Revoke</button>
                      )}
                    </div>}
                    {integration.webhookEndpoints.length > 0 && (
                      <ul className="callback-list">
                        {integration.webhookEndpoints.map((endpoint) => (
                          <li key={endpoint.id}>
                            <span className={statusClass(endpoint.status)}>{endpoint.status.replaceAll("_", " ")}</span>
                            <span className="callback-url">{endpoint.endpointUrl}</span>
                            <small>{endpoint.subscribedEvents.join(", ") || "No event types selected"}</small>
                            {canManage && endpoint.status === "PENDING_VERIFICATION" && (
                              <button className="secondary-button" type="button" disabled={busyId !== null} onClick={() => void runAction(
                                "/api/v1/admin/integrations/" + integration.id + "/webhooks/" + endpoint.id + "/verify",
                                "Callback verification",
                                undefined,
                                integration.id,
                              )}>Verify callback</button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {canManage && integration.status === "ACTIVE" && (
                      <details className="callback-registration">
                        <summary>Register callback URL</summary>
                        <form onSubmit={(event) => void registerCallback(event, integration)}>
                          <label>HTTPS callback URL<input name="endpointUrl" type="url" placeholder="https://school.example.org/callback" required maxLength={2048} /></label>
                          <label>Subscribed events<input name="subscribedEvents" placeholder="attendance.submitted, enrollment.updated" /></label>
                          <button className="secondary-button" type="submit" disabled={busyId !== null}>{busyId === integration.id ? "Registering…" : "Register and verify"}</button>
                        </form>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && integrations.length === 0 && (
                <tr><td colSpan={5} className="empty-table-cell">
                  <strong>{notice?.kind === "auth" ? "Integration access is unavailable" : "No integrations to show"}</strong>
                  <span>{notice?.kind === "auth" ? "Your account must have the integrations.read permission and a valid scope." : "Provision a client above to start the approval workflow."}</span>
                </td></tr>
              )}
              {loading && <tr><td colSpan={5} className="empty-table-cell">Loading protected integration records…</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
