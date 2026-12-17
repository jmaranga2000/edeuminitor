import { HttpException, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import { GovernmentPrincipalSchema, signInternalPrincipal, type InternalServiceAudience } from "../shared/auth/index.js";

@Injectable()
export class InternalServiceProxy {
  async forwardIntegrationToken(request: Request): Promise<unknown> {
    const baseUrl = process.env.INTEGRATION_SERVICE_URL ?? "http://127.0.0.1:4103/v1/";
    const target = new URL("auth/token", baseUrl.endsWith("/") ? baseUrl : baseUrl + "/");
    const authorization = request.header("authorization") ?? "";
    if (!/^Basic [A-Za-z0-9+/]+=*$/.test(authorization) || authorization.length > 8192) throw new UnauthorizedException("OAuth client authentication is required.");
    const form = request.body && typeof request.body === "object" ? request.body as Record<string, unknown> : {};
    const encoded = new URLSearchParams();
    for (const [key, value] of Object.entries(form)) { if (typeof value !== "string") throw new HttpException("Invalid OAuth form.", 400); encoded.set(key, value); }
    const response = await fetch(target, { method: "POST", headers: { authorization, accept: "application/json", "content-type": "application/x-www-form-urlencoded" }, body: encoded, redirect: "error", signal: AbortSignal.timeout(10000) });
    const payload: unknown = await response.json().catch(() => ({ error: "server_error" }));
    if (!response.ok) throw new HttpException(payload as string | object, response.status);
    return payload;
  }

  async forwardMachine(
    request: Request,
    service: "attendance" | "enrollment" | "staff" | "finance",
    route: string,
    body: unknown,
  ): Promise<unknown> {
    const config = {
      attendance: process.env.ATTENDANCE_SERVICE_URL ?? "http://127.0.0.1:4104/v1/",
      enrollment: process.env.ENROLLMENT_SERVICE_URL ?? "http://127.0.0.1:4105/v1/",
      staff: process.env.STAFF_SERVICE_URL ?? "http://127.0.0.1:4106/v1/",
      finance: process.env.FINANCE_SERVICE_URL ?? "http://127.0.0.1:4107/v1/",
    }[service];
    const authorization = request.header("authorization") ?? "";
    if (!/^Bearer [A-Za-z0-9._-]{20,8192}$/.test(authorization)) throw new UnauthorizedException("A machine bearer token is required.");
    const baseUrl = config.endsWith("/") ? config : config + "/";
    const target = new URL(route.replace(/^\/+/, ""), baseUrl);
    const headers = new Headers({ accept: "application/json", authorization, "content-type": "application/json" });
    const requestId = request.header("x-request-id");
    if (requestId && /^[A-Za-z0-9._:-]{1,128}$/.test(requestId)) headers.set("x-request-id", requestId);
    const response = await fetch(target, {
      method: request.method, headers, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(15000),
    });
    const text = await response.text();
    let payload: unknown = text;
    if (text) { try { payload = JSON.parse(text); } catch { payload = { message: text.slice(0, 4096) }; } }
    if (!response.ok) throw new HttpException(payload as string | object, response.status);
    return payload;
  }

  async forward(
    request: Request,
    service: "registry" | "geospatial" | "integration" | "attendance" | "enrollment" | "staff" | "finance",
    route: string,
    body?: unknown,
  ): Promise<unknown> {
    const config = {
      registry: { baseUrl: process.env.SCHOOL_REGISTRY_SERVICE_URL ?? "http://127.0.0.1:4101/v1/", audience: "school-registry" as const },
      geospatial: { baseUrl: process.env.GEOSPATIAL_SERVICE_URL ?? "http://127.0.0.1:4102/v1/", audience: "geospatial" as const },
      integration: { baseUrl: process.env.INTEGRATION_SERVICE_URL ?? "http://127.0.0.1:4103/v1/", audience: "integration-service" as const },
      attendance: { baseUrl: process.env.ATTENDANCE_SERVICE_URL ?? "http://127.0.0.1:4104/v1/", audience: "attendance" as const },
      enrollment: { baseUrl: process.env.ENROLLMENT_SERVICE_URL ?? "http://127.0.0.1:4105/v1/", audience: "enrollment" as const },
      staff: { baseUrl: process.env.STAFF_SERVICE_URL ?? "http://127.0.0.1:4106/v1/", audience: "staff" as const },
      finance: { baseUrl: process.env.FINANCE_SERVICE_URL ?? "http://127.0.0.1:4107/v1/", audience: "finance" as const },
    }[service];
    const baseUrl = config.baseUrl.endsWith("/") ? config.baseUrl : config.baseUrl + "/";
    const target = new URL(route.replace(/^\/+/, ""), baseUrl);
    const queryIndex = request.originalUrl.indexOf("?");
    if (queryIndex >= 0) target.search = request.originalUrl.slice(queryIndex);

    const actor = GovernmentPrincipalSchema.safeParse(request.principal);
    if (!actor.success) throw new UnauthorizedException("Verified actor context is missing.");
    const signed = await signInternalPrincipal(actor.data, config.audience as InternalServiceAudience);
    const headers = new Headers({ accept: "application/json", authorization: "Bearer " + signed.token });
    const requestId = request.header("x-request-id");
    if (requestId && /^[A-Za-z0-9._:-]{1,128}$/.test(requestId)) headers.set("x-request-id", requestId);
    if (body !== undefined) headers.set("content-type", "application/json");

    const response = await fetch(target, {
      method: request.method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 204) return null;

    const text = await response.text();
    let payload: unknown = text;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { message: text.slice(0, 4096) };
      }
    }
    if (!response.ok) throw new HttpException(payload as string | object, response.status);
    return payload;
  }
}
