import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { timingSafeEqual } from "node:crypto";
import { GovernmentPrincipalSchema, hasPermission } from "./principal.js";

const REQUIRED_PERMISSION = "edumonitor:required-permission";
const PUBLIC_ROUTE = "edumonitor:public-route";

type PrincipalRequest = {
  principal?: unknown;
  authSource?: "session" | "internal";
  authCsrfToken?: string;
  authSession?: { mfaVerified: boolean; mustChangePassword?: boolean; mfaSetupRequired?: boolean; mfaRequired?: boolean };
  path?: string;
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
};

export const RequirePermission = (permission: string) => SetMetadata(REQUIRED_PERMISSION, permission);
export const PublicRoute = () => SetMetadata(PUBLIC_ROUTE, true);

function equalToken(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cookie(header: string | string[] | undefined, name: string): string | undefined {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return undefined;
  for (const item of value.split(";")) {
    const index = item.indexOf("=");
    if (index < 0 || item.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(item.slice(index + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

@Injectable()
export class GovernmentPrincipalGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const handler = context.getHandler();
    const controller = context.getClass();
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [handler, controller])) return true;

    const request = context.switchToHttp().getRequest<PrincipalRequest>();
    const parsed = GovernmentPrincipalSchema.safeParse(request.principal);
    if (!parsed.success) throw new UnauthorizedException("A verified government principal is required.");

    const requestPath = request.path ?? "";
    const endsWithAuthRoute = (suffix: string) => requestPath.endsWith(suffix);
    const isPasswordSetupRoute = endsWithAuthRoute("/auth/change-password");
    const isMfaSetupRoute = endsWithAuthRoute("/auth/mfa/setup") || endsWithAuthRoute("/auth/mfa/verify");
    const isSessionRoute = endsWithAuthRoute("/auth/session");
    const isLogoutRoute = endsWithAuthRoute("/auth/logout");
    if (request.authSession?.mustChangePassword === true && !(isPasswordSetupRoute || isSessionRoute || isLogoutRoute)) {
      throw new ForbiddenException("Change the temporary password before using the portal.");
    }
    if (request.authSession?.mfaRequired === true && !(isPasswordSetupRoute || isMfaSetupRoute || isSessionRoute || isLogoutRoute)) {
      throw new ForbiddenException("Complete authenticator verification before using the portal.");
    }

    const required = this.reflector.getAllAndOverride<string>(REQUIRED_PERMISSION, [handler, controller]);
    if (request.authSource === "session" && required && ["users.manage", "integrations.manage", "platform.configuration.manage"].includes(required) && request.authSession?.mfaVerified !== true) {
      throw new ForbiddenException("This administrative action requires an MFA-verified session.");
    }
    if (request.authSource === "session" && ["POST", "PUT", "PATCH", "DELETE"].includes((request.method ?? "").toUpperCase())) {
      const expectedOrigin = process.env.GOVERNMENT_PORTAL_ORIGIN;
      const origin = request.headers?.origin;
      const csrfCookie = cookie(request.headers?.cookie, "edumonitor_csrf");
      const csrfHeader = request.headers?.["x-csrf-token"];
      const csrf = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;
      if (!expectedOrigin || origin !== expectedOrigin || !csrfCookie || !csrf || !equalToken(csrfCookie, csrf) ||
          typeof request.authCsrfToken !== "string" || !equalToken(request.authCsrfToken, csrf)) {
        throw new ForbiddenException("The session origin or CSRF token is invalid.");
      }
    }

    request.principal = parsed.data;
    if (required && !hasPermission(parsed.data, required)) {
      throw new ForbiddenException("The principal does not have the required permission.");
    }
    return true;
  }
}

