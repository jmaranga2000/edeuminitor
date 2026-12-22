import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { ConflictException, ForbiddenException, UnauthorizedException } from "../../shared/http/errors";
import { GovernmentPrincipalSchema, type GovernmentPrincipal } from "../../shared/auth/index";
import { AuditLogModel, GovernmentSessionModel, GovernmentUserModel, consumeMongoRateLimit } from "../../shared/database/index";
import { verifyPassword, hashPassword } from "./password";

const IDLE_TTL_SECONDS = 30 * 60;
const ABSOLUTE_TTL_SECONDS = 8 * 60 * 60;

type GovernmentSession = {
  userId: string;
  sessionVersion: number;
  csrfToken: string;
  createdAt: number;
  mfaVerified?: boolean;
  mustChangePassword: boolean;
};

type Account = {
  principal: GovernmentPrincipal;
  sessionVersion: number;
  displayName: string;
  email: string | null;
  mustChangePassword: boolean;
};

export type ResolvedGovernmentSession = {
  principal: GovernmentPrincipal;
  csrfToken: string;
  sessionId: string;
  displayName: string;
  email: string | null;
  mustChangePassword: boolean;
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

function safeReturnTo(value: string | undefined, fallback = "/schools"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.startsWith("/\\") || /[\r\n]/.test(value)) {
    return fallback;
  }
  return value;
}

function normalizedEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class GovernmentAuthService {
  constructor() {}

  async login(
    emailInput: string,
    password: string,
    returnTo: string | undefined,
    requestIp: string,
    userAgent: string,
  ): Promise<{
    sessionId: string;
    csrfToken: string;
    returnTo: string;
    expiresIn: number;
    mustChangePassword: boolean;
  }> {
    const email = normalizedEmail(emailInput);
    await this.rateLimit("auth:login:ip:" + hash(requestIp), 30, 900);
    await this.rateLimit("auth:login:email:" + hash(email), 10, 900);

    const user = await GovernmentUserModel.findOne({ email })
      .select("_id email displayName status roleCodes permissions geographyScopes authSessionVersion mustChangePassword +passwordHash")
      .lean().exec();
    const storedPasswordHash = typeof user?.passwordHash === "string" ? user.passwordHash : null;
    const passwordValid = await verifyPassword(password, storedPasswordHash);
    const accountStatus = typeof user?.status === "string" ? user.status : "";
    if (!user || !passwordValid || (accountStatus !== "ACTIVE" && accountStatus !== "INVITED")) {
      await this.writeAudit(null, "auth.password.login", "government_user", null, "DENIED", { reason: "invalid_credentials" }, requestIp, userAgent);
      throw new UnauthorizedException("Email or password is incorrect.");
    }
    if (typeof user._id !== "string") throw new Error("Stored government user id is invalid.");

    const account = await this.loadAccountById(user._id);
    if (!account) {
      await this.writeAudit(user._id, "auth.password.login", "government_user", user._id, "DENIED", { reason: "account_inactive" }, requestIp, userAgent);
      throw new UnauthorizedException("Email or password is incorrect.");
    }

    if (account.principal.roleCodes.includes("PLATFORM_ADMIN")) {
      await this.writeAudit(user._id, "auth.password.login", "government_user", user._id, "DENIED", { reason: "platform_identity_boundary" }, requestIp, userAgent);
      throw new ForbiddenException("Platform administrators are not provisioned through the government portal.");
    }

    const mustChangePassword = account.mustChangePassword;
    const session = await this.createSession(user._id, account.sessionVersion, mustChangePassword);
    await GovernmentUserModel.updateOne({ _id: user._id }, { $set: { lastAuthenticatedAt: new Date() } }).exec();
    await this.writeAudit(user._id, "auth.password.login", "government_user", user._id, "SUCCESS", {
      roles: account.principal.roleCodes,
      mustChangePassword,
    }, requestIp, userAgent);

    return {
      ...session,
      returnTo: safeReturnTo(returnTo, account.principal.roleCodes.includes("DEVELOPER") ? "/developers/sandbox" : "/schools"),
      expiresIn: this.idleTtl,
      mustChangePassword,
    };
  }

  async registerDeveloper(emailInput: string, password: string, requestIp: string, userAgent: string) {
    const email = normalizedEmail(emailInput);
    await this.rateLimit("auth:developer-register:ip:" + hash(requestIp), 10, 900);
    await this.rateLimit("auth:developer-register:email:" + hash(email), 3, 900);
    if (await GovernmentUserModel.exists({ email })) {
      throw new ConflictException("An account with this email already exists. Sign in instead.");
    }

    const passwordHash = await hashPassword(password);
    const localPart = email.split("@")[0] ?? "developer";
    const displayName = localPart.replace(/[._+-]+/g, " ").trim().replace(/\b\p{L}/gu, (letter) => letter.toUpperCase()) || "Developer";
    const userId = randomUUID();
    try {
      await GovernmentUserModel.create({
        _id: userId,
        email,
        passwordHash,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
        displayName,
        status: "ACTIVE",
        roleCodes: ["DEVELOPER"],
        permissions: ["developers.sandbox"],
        geographyScopes: [],
        authSessionVersion: 1,
        lastAuthenticatedAt: new Date(),
      });
    } catch (error: unknown) {
      const code = typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
      if (code === 11000) throw new ConflictException("An account with this email already exists. Sign in instead.");
      throw error;
    }

    await this.writeAudit(userId, "developer.account.register", "government_user", userId, "SUCCESS", { roles: ["DEVELOPER"] }, requestIp, userAgent);
    const session = await this.createSession(userId, 1, false);
    return { ...session, expiresIn: this.idleTtl };
  }

  async changePassword(
    sessionId: string | undefined,
    newPassword: string,
    requestIp: string,
    userAgent: string,
  ) {
    const current = await this.readSession(sessionId);
    if (!current || !current.session.mustChangePassword) {
      throw new ForbiddenException("There is no required password change for this session.");
    }
    const account = await this.loadAccountById(current.session.userId);
    if (!account || account.sessionVersion !== current.session.sessionVersion) {
      throw new UnauthorizedException("Sign in again to continue.");
    }
    const passwordHash = await hashPassword(newPassword);
    const newVersion = account.sessionVersion + 1;
    const update = await GovernmentUserModel.updateOne(
      { _id: current.session.userId, authSessionVersion: account.sessionVersion, status: { $in: ["ACTIVE", "INVITED"] } },
      {
        $set: { passwordHash, passwordChangedAt: new Date(), mustChangePassword: false, status: "ACTIVE" },
        $inc: { authSessionVersion: 1 },
      },
    ).exec();
    if (update.modifiedCount !== 1) throw new UnauthorizedException("Sign in again to continue.");

    await GovernmentSessionModel.deleteOne({ _id: current.key }).exec();
    const created = await this.createSession(current.session.userId, newVersion, false);
    await this.writeAudit(current.session.userId, "auth.password.change", "government_user", current.session.userId, "SUCCESS", {}, requestIp, userAgent);
    return { ...created, expiresIn: this.idleTtl };
  }

  async resolveSession(sessionId: string | undefined): Promise<ResolvedGovernmentSession | null> {
    const stored = await this.readSession(sessionId);
    if (!stored) return null;
    const { session, key } = stored;
    const now = Date.now();
    const remaining = this.absoluteTtl - Math.floor((now - session.createdAt) / 1000);
    if (remaining <= 0) {
      await GovernmentSessionModel.deleteOne({ _id: key }).exec();
      return null;
    }
    const account = await this.loadAccountById(session.userId);
    if (!account || account.sessionVersion !== session.sessionVersion || account.principal.roleCodes.includes("PLATFORM_ADMIN")) {
      await GovernmentSessionModel.deleteOne({ _id: key }).exec();
      return null;
    }
    const mustChangePassword = session.mustChangePassword || account.mustChangePassword;
    await GovernmentSessionModel.updateOne(
      { _id: key },
      { $set: { expiresAt: new Date(now + Math.min(this.idleTtl, remaining) * 1000) } },
    ).exec();
    return {
      principal: account.principal,
      csrfToken: session.csrfToken,
      sessionId: sessionId!,
      displayName: account.displayName,
      email: account.email,
      mustChangePassword,
      expiresAt: new Date(now + Math.min(this.idleTtl, remaining) * 1000).toISOString(),
    };
  }

  async logout(sessionId: string | undefined): Promise<void> {
    const stored = await this.readSession(sessionId);
    if (stored) await GovernmentSessionModel.deleteOne({ _id: stored.key }).exec();
  }

  async hasValidCsrf(sessionId: string | undefined, cookieToken: string | undefined, headerToken: string | undefined): Promise<boolean> {
    if (!sessionId || !cookieToken || !headerToken || !tokenEqual(cookieToken, headerToken)) return false;
    const stored = await this.readSession(sessionId);
    return Boolean(stored && tokenEqual(stored.session.csrfToken, headerToken));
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

  private async createSession(userId: string, sessionVersion: number, mustChangePassword: boolean) {
    const csrfToken = randomBytes(32).toString("base64url");
    const sessionId = randomBytes(32).toString("base64url");
    const session: GovernmentSession = {
      userId,
      sessionVersion,
      csrfToken,
      createdAt: Date.now(),
      mustChangePassword,
    };
    await GovernmentSessionModel.create({
      _id: this.sessionKey(sessionId),
      payload: session,
      expiresAt: new Date(Date.now() + this.idleTtl * 1000),
    });
    return { sessionId, csrfToken };
  }

  private async readSession(sessionId: string | undefined): Promise<{ key: string; session: GovernmentSession } | null> {
    if (!sessionId || !/^[A-Za-z0-9_-]{43}$/.test(sessionId)) return null;
    const key = this.sessionKey(sessionId);
    const stored = await GovernmentSessionModel.findOne({ _id: key, expiresAt: { $gt: new Date() } }).lean().exec();
    if (!stored) return null;
    const payload = stored.payload;
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
      await GovernmentSessionModel.deleteOne({ _id: key }).exec();
      return null;
    }
    const session = payload as GovernmentSession;
    if (
      typeof session.userId !== "string" ||
      !Number.isSafeInteger(session.sessionVersion) ||
      typeof session.csrfToken !== "string" ||
      typeof session.createdAt !== "number" ||
      (session.mfaVerified !== undefined && typeof session.mfaVerified !== "boolean") ||
      typeof session.mustChangePassword !== "boolean"
    ) {
      await GovernmentSessionModel.deleteOne({ _id: key }).exec();
      return null;
    }
    return { key, session };
  }

  private async rateLimit(key: string, limit: number, seconds: number): Promise<void> {
    const count = await consumeMongoRateLimit(key, limit, seconds);
    if (count > limit) throw new ForbiddenException("Too many authentication attempts. Try again later.");
  }

  private async loadAccountById(userId: string): Promise<Account | null> {
    const user = await GovernmentUserModel.findOne({ _id: userId, status: { $in: ["ACTIVE", "INVITED"] } })
      .select("_id email displayName status roleCodes permissions geographyScopes authSessionVersion mustChangePassword")
      .lean().exec();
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
      mustChangePassword: user.mustChangePassword === true,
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
