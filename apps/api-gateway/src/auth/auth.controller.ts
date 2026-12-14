import {
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import { PublicRoute } from "@edumonitor/auth";
import type { Request, Response } from "express";
import { GovernmentAuthService } from "./government-auth.service.js";

type AuthenticatedRequest = Request & {
  principal?: unknown;
  authSource?: "session";
  authSession?: { sessionId: string; csrfToken: string; displayName: string; email: string | null; mfaVerified: boolean; expiresAt: string };
};

function cookieValue(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const item of header.split(";")) {
    const index = item.indexOf("=");
    if (index < 0) continue;
    if (item.slice(0, index).trim() === name) return item.slice(index + 1).trim();
  }
  return undefined;
}

function setCookie(response: Response, value: string): void {
  response.append("set-cookie", value);
}

function cookie(name: string, value: string, options: { maxAge?: number; httpOnly?: boolean; secure?: boolean; path?: string } = {}): string {
  const parts = [name + "=" + encodeURIComponent(value), "Path=" + (options.path ?? "/"), "SameSite=Lax"];
  if (options.maxAge !== undefined) parts.push("Max-Age=" + options.maxAge);
  if (options.httpOnly) parts.push("HttpOnly");
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

function secureCookie(): boolean {
  return process.env.NODE_ENV === "production" || process.env.SESSION_COOKIE_SECURE === "true";
}

@Controller()
export class AuthController {
  constructor(private readonly auth: GovernmentAuthService) {}

  @Get("auth/login")
  @PublicRoute()
  async login(@Query("returnTo") returnTo: string | undefined, @Req() request: Request, @Res() response: Response) {
    try {
      const started = await this.auth.beginLogin(returnTo, request.ip ?? "unknown");
      setCookie(response, cookie("edumonitor_oidc_state", started.state, {
        maxAge: 300,
        httpOnly: true,
        secure: secureCookie(),
        path: "/api/v1/auth",
      }));
      response.redirect(started.url);
    } catch {
      response.redirect("/login?error=identity_unavailable");
    }
  }

  @Get("auth/callback")
  @PublicRoute()
  async callback(
    @Query("code") code: string | undefined,
    @Query("state") state: string | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const stateCookie = cookieValue(request.headers.cookie, "edumonitor_oidc_state");
    setCookie(response, cookie("edumonitor_oidc_state", "", { maxAge: 0, httpOnly: true, secure: secureCookie(), path: "/api/v1/auth" }));
    if (!code || !state) {
      response.redirect("/login?error=sign_in_incomplete");
      return;
    }
    try {
      const result = await this.auth.completeLogin(
        code,
        state,
        stateCookie,
        request.ip ?? "unknown",
        request.header("user-agent") ?? "",
      );
      setCookie(response, cookie("edumonitor_session", result.sessionId, {
        maxAge: result.expiresIn,
        httpOnly: true,
        secure: secureCookie(),
      }));
      setCookie(response, cookie("edumonitor_csrf", result.csrfToken, {
        maxAge: result.expiresIn,
        secure: secureCookie(),
      }));
      response.redirect(result.returnTo);
    } catch (error: unknown) {
      const status = typeof error === "object" && error !== null && "status" in error ? Number((error as { status: unknown }).status) : 0;
      response.redirect(status === 403 ? "/login?error=not_authorized" : "/login?error=sign_in_failed");
    }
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
    };
  }

  @Post("auth/logout")
  async logout(@Req() request: Request, @Res() response: Response) {
    const sessionId = cookieValue(request.headers.cookie, "edumonitor_session");
    const endSessionUrl = await this.auth.logout(sessionId);
    setCookie(response, cookie("edumonitor_session", "", { maxAge: 0, httpOnly: true, secure: secureCookie() }));
    setCookie(response, cookie("edumonitor_csrf", "", { maxAge: 0, secure: secureCookie() }));
    response.status(200).json({ logoutUrl: endSessionUrl ?? "/login" });
  }
}
