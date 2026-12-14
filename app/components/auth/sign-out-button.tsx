"use client";

import { sessionFetch } from "@/lib/session-fetch";

export function SignOutButton() {
  async function signOut(): Promise<void> {
    try {
      const response = await sessionFetch("/api/v1/auth/logout", { method: "POST", cache: "no-store" });
      const result: unknown = await response.json();
      if (typeof result === "object" && result !== null && "logoutUrl" in result && typeof result.logoutUrl === "string") {
        window.location.assign(result.logoutUrl);
        return;
      }
    } catch {
      // Clear the local browser state by returning to sign-in if the gateway is unavailable.
    }
    window.location.assign("/login");
  }
  return <button className="secondary-button" type="button" onClick={() => void signOut()}>Sign out</button>;
}

