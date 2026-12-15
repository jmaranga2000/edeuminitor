import type { NextFunction, Request, Response } from "express";
import type { GovernmentAuthService } from "./government-auth.service.js";

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const item of header.split(";")) {
    const separator = item.indexOf("=");
    if (separator < 0 || item.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(item.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function sessionCookie(value: string, maxAge: number): string {
  const parts = ["edumonitor_session=" + encodeURIComponent(value), "Path=/", "SameSite=Lax", "HttpOnly", "Max-Age=" + maxAge];
  if (process.env.NODE_ENV === "production" || process.env.SESSION_COOKIE_SECURE === "true") parts.push("Secure");
  return parts.join("; ");
}

function csrfCookie(value: string, maxAge: number): string {
  const parts = ["edumonitor_csrf=" + encodeURIComponent(value), "Path=/", "SameSite=Lax", "Max-Age=" + maxAge];
  if (process.env.NODE_ENV === "production" || process.env.SESSION_COOKIE_SECURE === "true") parts.push("Secure");
  return parts.join("; ");
}

export function gatewayAuthMiddleware(auth: GovernmentAuthService) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const sessionId = readCookie(request.headers.cookie, "edumonitor_session");
    void auth.resolveSession(sessionId).then((session) => {
      if (session) {
        request.principal = session.principal;
        request.authSource = "session";
        request.authCsrfToken = session.csrfToken;
        request.authSession = {
          sessionId: session.sessionId,
          csrfToken: session.csrfToken,
          displayName: session.displayName,
          email: session.email,
          mfaVerified: session.mfaVerified,
          mustChangePassword: session.mustChangePassword,
          mfaSetupRequired: session.mfaSetupRequired,
          mfaRequired: session.mfaRequired,
          expiresAt: session.expiresAt,
        };
        const remaining = Math.max(1, Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1000));
        response.append("set-cookie", sessionCookie(session.sessionId, remaining));
        response.append("set-cookie", csrfCookie(session.csrfToken, remaining));
      }
      next();
    }).catch(next);
  };
}

