"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

function errorMessage(body: unknown, status: number): string {
  if (typeof body === "object" && body !== null && "message" in body && typeof body.message === "string") return body.message;
  if (status === 409) return "An account with this email already exists. Sign in instead.";
  if (status >= 500) return "Account registration is temporarily unavailable. Please try again.";
  return "Account registration could not be completed. Check the details and try again.";
}

export function DeveloperSignupForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/v1/developer-auth/register", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessage(body, response.status));
        return;
      }
      window.location.assign("/developers/sandbox");
    } catch {
      setError("The account service is unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="login-form" onSubmit={submit}>
      <label>
        Email address
        <input type="email" name="email" autoComplete="email" required maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <label>
        Password
        <input type="password" name="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
        <span className="auth-field-help">Use 12 to 128 characters.</span>
      </label>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      <button className="primary-button auth-login-button" type="submit" disabled={busy}>{busy ? "Creating account…" : "Create developer account"}</button>
      <p className="auth-account-switch">Already registered? <Link href="/developers/login">Sign in</Link>.</p>
    </form>
  );
}
