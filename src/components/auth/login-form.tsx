"use client";

import { useState, type FormEvent } from "react";

type LoginResult = {
  returnTo?: string;
  mustChangePassword?: boolean;
  mfaSetupRequired?: boolean;
};

function errorMessage(body: unknown, status: number): string {
  if (typeof body === "object" && body !== null && "message" in body) {
    const message = (body as { message?: unknown }).message;
    if (typeof message === "string") return message;
    if (Array.isArray(message) && message.every((item) => typeof item === "string")) {
      return message.join(" ");
    }
  }
  if (status >= 500) {
    return "The sign-in service returned an error (HTTP " + status + "). Check the API service logs and MongoDB connection.";
  }
  if (status === 404) {
    return "The sign-in API route was not found. Check the Vercel Services routing and deploy from the repository root.";
  }
  return "Sign-in could not be completed. Check your details and try again.";
}

export function LoginForm({ returnTo = "/schools" }: { returnTo?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(totpCode ? { totpCode } : {}),
          returnTo,
        }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(errorMessage(body, response.status));
        return;
      }
      const result = body as LoginResult;
      if (result.mustChangePassword || result.mfaSetupRequired) {
        window.location.assign("/security/setup");
        return;
      }
      window.location.assign(result.returnTo?.startsWith("/") ? result.returnTo : "/schools");
    } catch {
      setError("The sign-in service is unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="login-form" onSubmit={submit}>
      <label>
        Email address
        <input
          type="email"
          name="email"
          autoComplete="username"
          required
          maxLength={320}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <label>
        Password
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          required
          maxLength={1024}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <label>
        Authenticator code <span className="optional-label">Optional for accounts with MFA</span>
        <input
          type="text"
          name="totpCode"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          value={totpCode}
          onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
        />
      </label>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      <button className="primary-button auth-login-button" type="submit" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
