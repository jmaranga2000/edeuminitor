import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import type { RedisClientType } from "redis";
import { GovernmentPrincipalSchema, type GovernmentPrincipal } from "@edumonitor/auth";
import { AuditLogModel, GovernmentUserModel } from "@edumonitor/database";
import {
  beginOidcLogin,
  createOidcLogoutUrl,
  exchangeOidcCode,
  type OidcIdentity,
  type OidcTransaction,
} from "./oidc-client.js";

export const REDIS_CLIENT = "EDUMONITOR_REDIS_CLIENT";
const IDLE_TTL_SECONDS = 30 * 60;
const ABSOLUTE_TTL_SECONDS = 8 * 60 * 60;
const ADMIN_ROLES_REQUIRE_MFA = new Set(["NATIONAL_ADMIN", "INTEGRATION_ADMIN", "PLATFORM_ADMIN"]);

type LoginState = OidcTransaction & { createdAt: number };
type GovernmentSession = {
  userId: string;
  sessionVersion: number;
  csrfToken: string;
  createdAt: number;
  mfaVerified: boolean;
  idToken: string;
};

export type ResolvedGovernmentSession = {
  principal: GovernmentPrincipal;
  csrfToken: string;
  sessionId: string;
  displayName: string;
  email: string | null;
  mfaVerified: boolean;
  expiresAt: string;
};

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function tokenEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function requiredPositiveInteger(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 60 || parsed > 86400) {
    throw new Error("Session TTL configuration must be an integer from 60 to 86400 seconds.");
  }
  return parsed;
}

@Injectable()
export class GovernmentAuthService {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisClientType,
  ) {}

  async beginLogin(returnTo: string | undefined, requestIp: string): Promise<{ url: string; state: string }> {
    await this.rateLimit("oidc-login:" + hash(requestIp), 12, 60);
    const { url, transaction } = await beginOidcLogin(returnTo);
    const state: LoginState = { ...transaction, createdAt: Date.now() };
    await this.redis.set("auth:oidc-state:" + hash(transaction.state), JSON.stringify(state), { EX: 300, NX: true });
    return { url, state: transaction.state };
  }

  async completeLogin(
    code: string,
    state: string,
    stateCookie: string | undefined,
    requestIp: string,
    userAgent: string,
  ): Promise<{ sessionId: string; csrfToken: string; returnTo: string; expiresIn: number }> {
    await this.rateLimit("oidc-callback:" + hash(requestIp), 20, 60);
    if (!stateCookie || !tokenEqual(state, stateCookie)) {
      await this.writeAudit(null, "auth.oidc.callback", "government_user", null, "DENIED", { reason: "state_mismatch" }, requestIp, userAgent);
      throw new UnauthorizedException("The sign-in transaction expired or could not be verified.");
    }
    const rawState = await this.redis.getDel("auth:oidc-state:" + hash(state));
    if (!rawState) throw new UnauthorizedException("The sign-in transaction expired or was already used.");
    const transaction: LoginState = JSON.parse(rawState) as LoginState;
    if (Date.now() - transaction.createdAt > 300_000) throw new UnauthorizedException("The sign-in transaction expired.");
    const identity = await exchangeOidcCode(code, transaction);
    const account = await this.loadAccount(identity);
    if (!account) {
      await this.writeAudit(null, "auth.oidc.login", "government_user", null, "DENIED", { reason: "account_not_provisioned", issuer: identity.issuer }, requestIp, userAgent);
      throw new ForbiddenException("This identity is not provisioned for EduMonitor access.");
    }
    if (account.principal.roleCodes.includes("PLATFORM_ADMIN")) {
      await this.writeAudit(account.principal.userId, "auth.oidc.login", "government_user", account.principal.userId, "DENIED", { reason: "platform_identity_boundary" }, requestIp, userAgent);
      throw new ForbiddenException("Platform operators must use the separate platform administration identity provider.");
    }
    if ([...account.principal.roleCodes].some((role) => ADMIN_ROLES_REQUIRE_MFA.has(role)) && !identity.mfaVerified) {
      await this.writeAudit(account.principal.userId, "auth.oidc.login", "government_user", account.principal.userId, "DENIED", { reason: "mfa_required" }, requestIp, userAgent);
      throw new ForbiddenException("Administrator sign-in requires the configured MFA assurance.");
    }
    const csrfToken = randomBytes(32).toString("base64url");
    const sessionId = randomBytes(32).toString("base64url");
    const session: GovernmentSession = {
      userId: account.principal.userId,
      sessionVersion: account.sessionVersion,
      csrfToken,
      createdAt: Date.now(),
      mfaVerified: identity.mfaVerified,
      idToken: identity.idToken,
    };
    await this.redis.set(this.sessionKey(sessionId), JSON.stringify(session), {
      EX: this.idleTtl,
      NX: true,
    });
    await GovernmentUserModel.updateOne(
      { _id: session.userId },
      { $set: { lastAuthenticatedAt: new Date() } },
    ).exec();
    if (identity.mfaVerified) {
      await GovernmentUserModel.updateOne(
        { _id: session.userId, mfaEnrolledAt: null },
        { $set: { mfaEnrolledAt: new Date() } },
      ).exec();
    }
    await this.writeAudit(session.userId, "auth.oidc.login", "government_user", session.userId, "SUCCESS", { roles: account.principal.roleCodes }, requestIp, userAgent);
    return { sessionId, csrfToken, returnTo: transaction.returnTo, expiresIn: this.idleTtl };
  }

  async resolveSession(sessionId: string | undefined): Promise<ResolvedGovernmentSession | null> {
    if (!sessionId || !/^[A-Za-z0-9_-]{43}$/.test(sessionId)) return null;
    const key = this.sessionKey(sessionId);
    const raw = await this.redis.get(key);
    if (!raw) return null;
    let session: GovernmentSession;
    try {
      session = JSON.parse(raw) as GovernmentSession;
    } catch {
      await this.redis.del(key);
      return null;
    }
    if (
      typeof session.userId !== "string" ||
      !Number.isSafeInteger(session.sessionVersion) ||
      typeof session.csrfToken !== "string" ||
      typeof session.createdAt !== "number" ||
      typeof session.mfaVerified !== "boolean" ||
      typeof session.idToken !== "string"
    ) {
      await this.redis.del(key);
      return null;
    }
    const now = Date.now();
    const absoluteTtl = this.absoluteTtl;
    const remaining = absoluteTtl - Math.floor((now - session.createdAt) / 1000);
    if (remaining <= 0) {
      await this.redis.del(key);
      return null;
    }
    const account = await this.loadAccountById(session.userId);
    if (!account || account.sessionVersion !== session.sessionVersion || account.principal.roleCodes.includes("PLATFORM_ADMIN")) {
      await this.redis.del(key);
      return null;
    }
    if ([...account.principal.roleCodes].some((role) => ADMIN_ROLES_REQUIRE_MFA.has(role)) && !session.mfaVerified) {
      await this.redis.del(key);
      return null;
    }
    await this.redis.expire(key, Math.min(this.idleTtl, remaining));
    return {
      principal: account.principal,
      csrfToken: session.csrfToken,
      sessionId,
      displayName: account.displayName,
      email: account.email,
      mfaVerified: session.mfaVerified,
      expiresAt: new Date(now + Math.min(this.idleTtl, remaining) * 1000).toISOString(),
    };
  }

  async logout(sessionId: string | undefined): Promise<string | null> {
    if (!sessionId || !/^[A-Za-z0-9_-]{43}$/.test(sessionId)) return null;
    const key = this.sessionKey(sessionId);
    const raw = await this.redis.getDel(key);
    if (!raw) return null;
    try {
      const session = JSON.parse(raw) as GovernmentSession;
      if (typeof session.idToken === "string") return await createOidcLogoutUrl(session.idToken);
    } catch {
      return null;
    }
    return null;
  }

  async hasValidCsrf(sessionId: string | undefined, cookieToken: string | undefined, headerToken: string | undefined): Promise<boolean> {
    if (!sessionId || !cookieToken || !headerToken || !tokenEqual(cookieToken, headerToken)) return false;
    const raw = await this.redis.get(this.sessionKey(sessionId));
    if (!raw) return false;
    try {
      const session = JSON.parse(raw) as GovernmentSession;
      return typeof session.csrfToken === "string" && tokenEqual(session.csrfToken, headerToken);
    } catch {
      return false;
    }
  }

  get idleTtl(): number {
    return requiredPositiveInteger(process.env.SESSION_IDLE_TTL_SECONDS, IDLE_TTL_SECONDS);
  }

  private get absoluteTtl(): number {
    return requiredPositiveInteger(process.env.SESSION_ABSOLUTE_TTL_SECONDS, ABSOLUTE_TTL_SECONDS);
  }

  private sessionKey(sessionId: string): string {
    return "auth:government-session:" + hash(sessionId);
  }

  private async rateLimit(key: string, limit: number, seconds: number): Promise<void> {
    const count = Number(await this.redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
      { keys: [key], arguments: [String(seconds)] },
    ));
    if (count > limit) throw new ForbiddenException("Too many authentication attempts. Try again later.");
  }

  private async loadAccount(identity: OidcIdentity) {
    const user = await GovernmentUserModel.findOne({
      oidcIssuer: identity.issuer,
      oidcSubject: identity.subject,
      status: "ACTIVE",
    }).select("_id").lean().exec();
    if (!user) return null;
    if (typeof user._id !== "string") throw new Error("Stored government user id is invalid.");
    return this.loadAccountById(user._id);
  }

  private async loadAccountById(userId: string): Promise<{
    principal: GovernmentPrincipal;
    sessionVersion: number;
    displayName: string;
    email: string | null;
  } | null> {
    const user = await GovernmentUserModel.findOne({ _id: userId, status: "ACTIVE" }).lean().exec();
    if (!user) return null;
    if (!Array.isArray(user.geographyScopes)) throw new Error("Stored government user scopes are invalid.");
    const geographyScopes = user.geographyScopes.flatMap((scope) => {
      if (typeof scope !== "object" || scope === null || Array.isArray(scope)) {
        throw new Error("Stored government user scope is invalid.");
      }
      const record = scope as Record<string, unknown>;
      const expiry = record.expiresAt;
      if (expiry !== undefined) {
        const expiryTime = expiry instanceof Date ? expiry.getTime() : typeof expiry === "string" ? Date.parse(expiry) : Number.NaN;
        if (!Number.isFinite(expiryTime)) throw new Error("Stored government user scope expiry is invalid.");
        if (expiryTime <= Date.now()) return [];
      }
      const { expiresAt: _expiresAt, ...activeScope } = record;
      return [activeScope];
    });
    const principal = GovernmentPrincipalSchema.parse({
      userId: user._id,
      roleCodes: user.roleCodes,
      permissions: user.permissions,
      geographyScopes,
    });
    if (
      typeof user.authSessionVersion !== "number" ||
      typeof user.displayName !== "string" ||
      (typeof user.email !== "string" && user.email !== null)
    ) {
      throw new Error("Stored government user profile is invalid.");
    }
    return {
      principal,
      sessionVersion: user.authSessionVersion,
      displayName: user.displayName,
      email: user.email,
    };
  }

  private async writeAudit(
    actorId: string | null,
    action: string,
    resourceType: string,
    resourceId: string | null,
    outcome: "SUCCESS" | "DENIED" | "FAILURE",
    details: Record<string, unknown>,
    sourceIp: string,
    userAgent: string,
  ): Promise<void> {
    await AuditLogModel.create({
      actorUserId: actorId,
      action,
      resourceType,
      resourceId,
      outcome,
      sourceIp: isIP(sourceIp) ? sourceIp : null,
      userAgent: userAgent.slice(0, 512),
      details,
    });
  }
}
