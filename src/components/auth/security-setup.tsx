"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { sessionFetch } from "@/lib/session-fetch";

type SessionInfo = {
  user?: { displayName?: string; email?: string | null };
  principal?: { roleCodes?: string[] };
  mustChangePassword?: boolean;
};

async function parseResponse(response: Response): Promise<Record<string, unknown>> {
  return await response.json().catch(() => ({})) as Record<string, unknown>;
}

function responseError(body: Record<string, unknown>): string {
  return typeof body.message === "string" ? body.message : "The request could not be completed.";
}

export function SecuritySetup() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch("/api/v1/auth/session", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          window.location.assign("/login");
          return;
        }
        setSession(await response.json() as SessionInfo);
      })
      .catch(() => setError("The sign-in service is unavailable."));
  }, []);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword.length < 12) {
      setError("Choose a password with at least 12 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await sessionFetch("/api/v1/auth/change-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ newPassword }),
      });
      const body = await parseResponse(response);
      if (!response.ok) {
        setError(responseError(body));
        return;
      }
      setNewPassword("");
      setConfirmPassword("");
      setSession((current) => current ? { ...current, mustChangePassword: false } : current);
    } catch {
      setError("The password could not be updated. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!session) return <p className="intro-copy">Loading account settings…</p>;
  const destination = session.principal?.roleCodes?.includes("DEVELOPER") ? "/developers/sandbox" : "/schools";
  if (!session.mustChangePassword) {
    return <div className="notice notice-neutral">Your account setup is complete. <Link href={destination}>Continue to EduMonitor</Link>.</div>;
  }

  return (
    <div className="security-setup">
      {session.user?.displayName && <p className="intro-copy">Account: {session.user.displayName}</p>}
      <form className="login-form" onSubmit={changePassword}>
        <p className="intro-copy">Set a private password before using the portal. Use at least 12 characters.</p>
        <label>
          New password
          <input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
        </label>
        <label>
          Confirm new password
          <input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
        </label>
        {error && <div className="notice notice-error" role="alert">{error}</div>}
        <button className="primary-button auth-login-button" disabled={busy}>{busy ? "Updating…" : "Save password"}</button>
      </form>
    </div>
  );
}
