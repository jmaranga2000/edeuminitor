import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import { PublicRoute } from "../../shared/auth/index.js";
import { z } from "zod";
import type { Request, Response } from "express";
import { GovernmentAuthService } from "./government-auth.service.js";

type AuthenticatedRequest = Request & {
  principal?: unknown;
  authSource?: "session";
  authSession?: {
    sessionId: string;
    csrfToken: string;
    displayName: string;
    email: string | null;
    mfaVerified: boolean;
    mustChangePassword: boolean;
    mfaSetupRequired: boolean;
    mfaRequired: boolean;
    expiresAt: string;
  };
};

const LoginSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(1024),
  totpCode: z.string().regex(/^\d{6}$/).optional(),
  returnTo: z.string().max(2048).optional(),
}).strict();
const ChangePasswordSchema = z.object({
  newPassword: z.string().min(12).max(128),
}).strict();
const MfaVerificationSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
}).strict();

function cookieValue(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const item of header.split(";")) {
    const index = item.indexOf("=");
    if (index < 0) continue;
    if (item.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(item.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function setCookie(response: Response, value: string): void {
  response.append("set-cookie", value);
}

function cookie(name: string, value: string, options: { maxAge?: number; httpOnly?: boolean; secure?: boolean } = {}): string {
  const parts = [name + "=" + encodeURIComponent(value), "Path=/", "SameSite=Lax"];
  if (options.maxAge !== undefined) parts.push("Max-Age=" + options.maxAge);
  if (options.httpOnly) parts.push("HttpOnly");
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

function secureCookie(): boolean {
  return process.env.NODE_ENV === "production" || process.env.SESSION_COOKIE_SECURE === "true";
}

function assertPortalOrigin(request: Request): void {
  const expectedOrigin = process.env.GOVERNMENT_PORTAL_ORIGIN;
  if (!expectedOrigin || request.header("origin") !== expectedOrigin) {
    throw new ForbiddenException("The sign-in request origin is invalid.");
  }
}

function setSessionCookies(response: Response, result: { sessionId: string; csrfToken: string; expiresIn: number }): void {
  setCookie(response, cookie("edumonitor_session", result.sessionId, {
    maxAge: result.expiresIn,
    httpOnly: true,
    secure: secureCookie(),
  }));
  setCookie(response, cookie("edumonitor_csrf", result.csrfToken, {
    maxAge: result.expiresIn,
    secure: secureCookie(),
  }));
}

function clearSessionCookies(response: Response): void {
  setCookie(response, cookie("edumonitor_session", "", { maxAge: 0, httpOnly: true, secure: secureCookie() }));
  setCookie(response, cookie("edumonitor_csrf", "", { maxAge: 0, secure: secureCookie() }));
}

@Controller()
export class AuthController {
  constructor(private readonly auth: GovernmentAuthService) {}

  @Post("auth/login")
  @PublicRoute()
  async login(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    assertPortalOrigin(request);
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const previousSession = cookieValue(request.headers.cookie, "edumonitor_session");
    if (previousSession) await this.auth.logout(previousSession);
    const result = await this.auth.login(
      parsed.data.email,
      parsed.data.password,
      parsed.data.totpCode,
      parsed.data.returnTo,
      request.ip ?? "unknown",
      request.header("user-agent") ?? "",
    );
    setSessionCookies(response, { sessionId: result.sessionId, csrfToken: result.csrfToken, expiresIn: result.expiresIn });
    response.setHeader("cache-control", "no-store");
    return {
      returnTo: result.returnTo,
      mustChangePassword: result.mustChangePassword,
      mfaSetupRequired: result.mfaSetupRequired,
    };
  }

  @Get("auth/session")
  @PublicRoute()
  session(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    if (!request.authSession || !request.principal) throw new UnauthorizedException("Sign in to continue.");
    response.setHeader("cache-control", "no-store");
    return {
      user: {
        userId: (request.principal as { userId: string }).userId,
        displayName: request.authSession.displayName,
        email: request.authSession.email,
      },
      principal: request.principal,
      csrfToken: request.authSession.csrfToken,
      expiresAt: request.authSession.expiresAt,
      mustChangePassword: request.authSession.mustChangePassword,
      mfaSetupRequired: request.authSession.mfaSetupRequired,
      mfaRequired: request.authSession.mfaRequired,
      mfaVerified: request.authSession.mfaVerified,
    };
  }

  @Post("auth/change-password")
  async changePassword(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const parsed = ChangePasswordSchema.safeParse(body);
    if (!parsed.success) throw new ForbiddenException(parsed.error.flatten());
    const result = await this.auth.changePassword(
      cookieValue(request.headers.cookie, "edumonitor_session"),
      parsed.data.newPassword,
      request.ip ?? "unknown",
      request.header("user-agent") ?? "",
    );
    setSessionCookies(response, result);
    response.setHeader("cache-control", "no-store");
    return {
      mustChangePassword: false,
      mfaSetupRequired: result.mfaSetupRequired,
    };
  }

  @Post("auth/mfa/setup")
  async beginMfaSetup(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.beginMfaEnrollment(cookieValue(request.headers.cookie, "edumonitor_session"));
    response.setHeader("cache-control", "no-store");
    return result;
  }

  @Post("auth/mfa/verify")
  async verifyMfaSetup(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const parsed = MfaVerificationSchema.safeParse(body);
    if (!parsed.success) throw new ForbiddenException(parsed.error.flatten());
    const result = await this.auth.verifyMfaEnrollment(
      cookieValue(request.headers.cookie, "edumonitor_session"),
      parsed.data.code,
      request.ip ?? "unknown",
      request.header("user-agent") ?? "",
    );
    setSessionCookies(response, result);
    response.setHeader("cache-control", "no-store");
    return { mfaVerified: true };
  }

  @Post("auth/logout")
  @PublicRoute()
  async logout(@Req() request: Request, @Res() response: Response) {
    assertPortalOrigin(request);
    const sessionId = cookieValue(request.headers.cookie, "edumonitor_session");
    if (sessionId) {
      const activeSession = await this.auth.resolveSession(sessionId);
      if (activeSession) {
        const cookieToken = cookieValue(request.headers.cookie, "edumonitor_csrf");
        const headerToken = request.header("x-csrf-token");
        if (!(await this.auth.hasValidCsrf(sessionId, cookieToken, headerToken))) {
          throw new ForbiddenException("The session CSRF token is invalid.");
        }
        await this.auth.logout(sessionId);
      }
    }
    clearSessionCookies(response);
    response.setHeader("cache-control", "no-store");
    response.status(200).json({ logoutUrl: "/login" });
  }
}
