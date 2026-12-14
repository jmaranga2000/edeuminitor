"use client";

function readCsrfCookie(): string | undefined {
  if (typeof document === "undefined") return undefined;
  const item = document.cookie.split(";").map((value) => value.trim()).find((value) => value.startsWith("edumonitor_csrf="));
  if (!item) return undefined;
  try { return decodeURIComponent(item.slice("edumonitor_csrf=".length)); } catch { return undefined; }
}

export function sessionFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const method = (init.method ?? "GET").toUpperCase();
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const token = readCsrfCookie();
    if (token) headers.set("x-csrf-token", token);
  }
  return fetch(input, { ...init, headers, credentials: init.credentials ?? "include" });
}

