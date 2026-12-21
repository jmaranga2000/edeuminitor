import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { ForbiddenException, UnauthorizedException } from "../../shared/http/errors";
import { GovernmentPrincipalSchema, type GovernmentPrincipal } from "../../shared/auth/index";
import { AuditLogModel, GovernmentSessionModel, GovernmentUserModel, PendingMfaEnrollmentModel, consumeMongoRateLimit } from "../../shared/database/index";
import { verifyPassword, hashPassword } from "./password";
import { assertTotpEncryptionKeyConfigured, createTotpSecret, decryptTotpSecret, encryptTotpSecret, hashMfaSessionKey, totpProvisioningUri, verifyTotp } from "./totp";

const IDLE_TTL_SECONDS = 30 * 60;
const ABSOLUTE_TTL_SECONDS = 8 * 60 * 60;
const MFA_ENROLLMENT_TTL_SECONDS = 10 * 60;
const ADMIN_ROLES_REQUIRE_MFA = new Set(["NATIONAL_ADMIN", "INTEGRATION_ADMIN", "PLATFORM_ADMIN"]);

type GovernmentSession = {
  userId: string;
  sessionVersion: number;
  csrfToken: string;
  createdAt: number;
  mfaVerified: boolean;
  mustChangePassword: boolean;
};

type Account = {
  principal: GovernmentPrincipal;
  sessionVersion: number;
  displayName: string;
  email: string | null;
  mustChangePassword: boolean;
  mfaEnrolled: boolean;
};

export type ResolvedGovernmentSession = {
  principal: GovernmentPrincipal;
  csrfToken: string;
  sessionId: string;
  displayName: string;
  email: string | null;
  mfaVerified: boolean;
  mustChangePassword: boolean;
  mfaSetupRequired: boolean;
  mfaRequired: boolean;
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

function safeReturnTo(value: string | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.startsWith("/\\") || /[\r\n]/.test(value)) {
    return "/schools";
  }
  return value;
}

function isAdminRole(roleCodes: readonly string[]): boolean {
  return roleCodes.some((role) => ADMIN_ROLES_REQUIRE_MFA.has(role));
}

function normalizedEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class GovernmentAuthService {
  constructor() {}

  async login(
    emailInput: string,
    password: string,
    totpCode: string | undefined,
    returnTo: string | undefined,
    requestIp: string,
    userAgent: string,
  ): Promise<{
    sessionId: string;
    csrfToken: string;
    returnTo: string;
    expiresIn: number;
    mustChangePassword: boolean;
    mfaSetupRequired: boolean;
  }> {
    const email = normalizedEmail(emailInput);
    await this.rateLimit("auth:login:ip:" + hash(requestIp), 30, 900);
    await this.rateLimit("auth:login:email:" + hash(email), 10, 900);

    const user = await GovernmentUserModel.findOne({ email })
      .select("_id email displayName status roleCodes permissions geographyScopes authSessionVersion mustChangePassword mfaEnrolledAt +passwordHash +mfaSecretCiphertext")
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

    const needsMfa = isAdminRole(account.principal.roleCodes);
    const mfaEnrolled = account.mfaEnrolled;
    let mfaVerified = false;
    if (needsMfa && mfaEnrolled) {
      const encryptedMfaSecret = typeof user.mfaSecretCiphertext === "string" ? user.mfaSecretCiphertext : null;
      if (!totpCode || !encryptedMfaSecret) {
        throw new UnauthorizedException("Enter the code from your authenticator app.");
      }
      let secret: string;
      try {
        secret = decryptTotpSecret(encryptedMfaSecret);
      } catch {
        throw new UnauthorizedException("The authenticator setup is unavailable. Contact an administrator.");
      }
      if (!verifyTotp(secret, totpCode)) {
        await this.writeAudit(user._id, "auth.password.mfa", "government_user", user._id, "DENIED", { reason: "invalid_totp" }, requestIp, userAgent);
        throw new UnauthorizedException("The authenticator code is incorrect.");
      }
      mfaVerified = true;
    }

    const mustChangePassword = account.mustChangePassword;
    const session = await this.createSession(user._id, account.sessionVersion, mfaVerified, mustChangePassword);
    await GovernmentUserModel.updateOne({ _id: user._id }, { $set: { lastAuthenticatedAt: new Date() } }).exec();
    await this.writeAudit(user._id, "auth.password.login", "government_user", user._id, "SUCCESS", {
      roles: account.principal.roleCodes,
      mfaVerified,
      mustChangePassword,
    }, requestIp, userAgent);

    return {
      ...session,
      returnTo: safeReturnTo(returnTo),
      expiresIn: this.idleTtl,
      mustChangePassword,
      mfaSetupRequired: needsMfa && !mfaEnrolled,
    };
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
    const mfaVerified = current.session.mfaVerified;
    const created = await this.createSession(current.session.userId, newVersion, mfaVerified, false);
    await this.writeAudit(current.session.userId, "auth.password.change", "government_user", current.session.userId, "SUCCESS", {}, requestIp, userAgent);
    const refreshed = await this.resolveSession(created.sessionId);
    return {
      ...created,
      expiresIn: this.idleTtl,
      mfaSetupRequired: refreshed?.mfaSetupRequired ?? false,
    };
  }

  async beginMfaEnrollment(sessionId: string | undefined) {
    const current = await this.resolveSession(sessionId);
    if (!current || current.mustChangePassword) throw new UnauthorizedException("Sign in to continue.");
    if (!current.email) throw new ForbiddenException("An email address is required to configure an authenticator.");
    assertTotpEncryptionKeyConfigured();
    const account = await this.loadAccountById(current.principal.userId);
    if (!account || account.mfaEnrolled) throw new ForbiddenException("An authenticator is already enrolled. Ask an administrator to reset MFA.");
    const secret = createTotpSecret();
    const key = this.mfaEnrollmentKey(current.sessionId);
    await PendingMfaEnrollmentModel.findOneAndUpdate(
      { _id: key },
      { $set: { secretCiphertext: encryptTotpSecret(secret), expiresAt: new Date(Date.now() + MFA_ENROLLMENT_TTL_SECONDS * 1000) } },
      { upsert: true },
    ).exec();
    return {
      secret,
      otpauthUri: totpProvisioningUri(secret, current.email),
      expiresIn: MFA_ENROLLMENT_TTL_SECONDS,
    };
  }

  async verifyMfaEnrollment(
    sessionId: string | undefined,
    code: string,
    requestIp: string,
    userAgent: string,
  ) {
    const current = await this.resolveSession(sessionId);
    if (!current || current.mustChangePassword) throw new UnauthorizedException("Sign in to continue.");
    const pendingKey = this.mfaEnrollmentKey(current.sessionId);
    const pending = await PendingMfaEnrollmentModel.findOne({ _id: pendingKey, expiresAt: { $gt: new Date() } }).lean().exec();
    if (!pending || typeof pending.secretCiphertext !== "string") {
      await PendingMfaEnrollmentModel.deleteOne({ _id: pendingKey }).exec();
      throw new UnauthorizedException("The authenticator setup expired. Start again.");
    }
    let secret: string;
    try { secret = decryptTotpSecret(pending.secretCiphertext); }
    catch { throw new UnauthorizedException("The authenticator setup is unavailable. Start again."); }
    await this.rateLimit("auth:mfa-enrollment:" + hash(current.principal.userId), 10, 900);
    if (!verifyTotp(secret, code)) throw new UnauthorizedException("The authenticator code is incorrect.");

    const eligibleStatuses = ["ACTIVE", "INVITED"];
    const latest = await GovernmentUserModel.findOne({
      _id: current.principal.userId,
      status: { $in: eligibleStatuses },
    })
      .select("authSessionVersion +mfaSecretCiphertext").lean().exec();
    if (!latest || typeof latest.authSessionVersion !== "number") throw new UnauthorizedException("Sign in again to continue.");
    if (typeof latest.mfaSecretCiphertext === "string") throw new ForbiddenException("An authenticator is already enrolled. Ask an administrator to reset MFA.");
    const newVersion = latest.authSessionVersion + 1;
    const update = await GovernmentUserModel.updateOne(
      {
        _id: current.principal.userId,
        authSessionVersion: latest.authSessionVersion,
        status: { $in: eligibleStatuses },
        mfaSecretCiphertext: null,
      },
      {
        $set: {
          mfaSecretCiphertext: encryptTotpSecret(secret),
          mfaEnrolledAt: new Date(),
          status: "ACTIVE",
        },
        $inc: { authSessionVersion: 1 },
      },
    ).exec();
    if (update.modifiedCount !== 1) throw new UnauthorizedException("Sign in again to continue.");

    await PendingMfaEnrollmentModel.deleteOne({ _id: pendingKey }).exec();
    const key = this.sessionKey(current.sessionId);
    await GovernmentSessionModel.deleteOne({ _id: key }).exec();
    const created = await this.createSession(current.principal.userId, newVersion, true, false);
    await this.writeAudit(current.principal.userId, "auth.mfa.enroll", "government_user", current.principal.userId, "SUCCESS", {}, requestIp, userAgent);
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
    const mfaRequired = isAdminRole(account.principal.roleCodes) && !session.mfaVerified;
    const mfaSetupRequired = isAdminRole(account.principal.roleCodes) && !account.mfaEnrolled;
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
      mfaVerified: session.mfaVerified,
      mustChangePassword,
      mfaSetupRequired,
      mfaRequired,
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

  private mfaEnrollmentKey(sessionId: string): string {
    return "auth:mfa-enrollment:" + hashMfaSessionKey(sessionId);
  }

  private async createSession(userId: string, sessionVersion: number, mfaVerified: boolean, mustChangePassword: boolean) {
    const csrfToken = randomBytes(32).toString("base64url");
    const sessionId = randomBytes(32).toString("base64url");
    const session: GovernmentSession = {
      userId,
      sessionVersion,
      csrfToken,
      createdAt: Date.now(),
      mfaVerified,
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
      typeof session.mfaVerified !== "boolean" ||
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
      .select("_id email displayName status roleCodes permissions geographyScopes authSessionVersion mustChangePassword +mfaSecretCiphertext")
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
      mfaEnrolled: typeof user.mfaSecretCiphertext === "string" && user.mfaSecretCiphertext.length > 0,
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
