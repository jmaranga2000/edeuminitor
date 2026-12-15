"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { sessionFetch } from "@/lib/session-fetch";

type SessionInfo = {
  user?: { displayName?: string; email?: string | null };
  mustChangePassword?: boolean;
  mfaSetupRequired?: boolean;
  mfaRequired?: boolean;
};

type MfaSetup = { secret: string; otpauthUri: string; expiresIn: number };

async function parseResponse(response: Response): Promise<Record<string, unknown>> {
  return await response.json().catch(() => ({})) as Record<string, unknown>;
}

function responseError(body: Record<string, unknown>): string {
  return typeof body.message === "string" ? body.message : "The request could not be completed.";
}

export function SecuritySetup() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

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

  useEffect(() => {
    if (!session || session.mustChangePassword || !session.mfaSetupRequired || started.current) return;
    started.current = true;
    void sessionFetch("/api/v1/auth/mfa/setup", { method: "POST" })
      .then(async (response) => {
        const body = await parseResponse(response);
        if (!response.ok) {
          setError(responseError(body));
          return;
        }
        setSetup(body as MfaSetup);
      })
      .catch(() => setError("Could not start authenticator setup. Please retry."));
  }, [session]);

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
      setSession((current) => current ? {
        ...current,
        mustChangePassword: false,
        mfaSetupRequired: body.mfaSetupRequired === true,
      } : current);
    } catch {
      setError("The password could not be updated. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await sessionFetch("/api/v1/auth/mfa/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const body = await parseResponse(response);
      if (!response.ok) {
        setError(responseError(body));
        return;
      }
      window.location.assign("/schools");
    } catch {
      setError("The authenticator code could not be verified. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!session) return <p className="intro-copy">Loading account security settings…</p>;
  if (!session.mustChangePassword && !session.mfaSetupRequired) {
    return <div className="notice notice-neutral">Your account security setup is complete. <a href="/schools">Continue to the portal</a>.</div>;
  }

  return (
    <div className="security-setup">
      {session.user?.displayName && <p className="intro-copy">Account: {session.user.displayName}</p>}
      {session.mustChangePassword ? (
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
          <button className="primary-button auth-login-button" disabled={busy}>{busy ? "Updating…" : "Save password"}</button>
        </form>
      ) : session.mfaSetupRequired ? (
        <div className="login-form">
          <p className="intro-copy">Administrative access requires an authenticator app. Add this key in your app, then enter the current six-digit code.</p>
          {setup ? (
            <>
              <div className="mfa-secret" aria-label="Authenticator setup key">{setup.secret}</div>
              <p className="security-uri-label">Manual setup URI</p>
              <code className="security-uri">{setup.otpauthUri}</code>
              <form onSubmit={verifyMfa}>
                <label>
                  Six-digit authenticator code
                  <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
                </label>
                <button className="primary-button auth-login-button" disabled={busy}>{busy ? "Verifying…" : "Verify and continue"}</button>
              </form>
            </>
          ) : <p className="intro-copy">Preparing authenticator setup…</p>}
        </div>
      ) : (
        <div className="notice notice-error">Your authenticator verification is required. Sign out and sign in again with your current authenticator code.</div>
      )}
      {error && <div className="notice notice-error" role="alert">{error}</div>}
    </div>
  );
}
