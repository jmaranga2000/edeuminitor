import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from "../../shared/http/errors";
import { importPKCS8, SignJWT } from "jose";
import {
  AuditLogModel,
  CountyModel,
  IntegrationCredentialRotationModel,
  SchoolIntegrationModel,
  SchoolModel,
  SyncLogModel,
  WebhookEndpointModel,
  withMongoTransaction,
  consumeMongoRateLimit,
} from "../../shared/database/index";
import {
  GovernmentPrincipalSchema,
  schoolRecordScopeFilter,
  type GovernmentPrincipal,
} from "../../shared/auth/index";
import {
  CreateIntegrationSchema,
  CreateWebhookSchema,
  IntegrationSchoolSearchQuerySchema,
  type CreateWebhookInput,
} from "../../shared/contracts/index";
import { encryptWebhookSecret } from "../../shared/security/index";
import { requestPinnedChallenge, publicHttpsEndpoint } from "./callback-security";

type RequestMetadata = { sourceIp: string; userAgent: string };
type SchoolRow = {
  id: string;
  name: string | null;
  status: string;
  approvalStatus: string;
  countyId: string | null;
  subCountyId: string | null;
  wardId: string | null;
  officialCode: string | null;
};
type IntegrationRow = {
  id: string;
  clientId: string;
  credentialHash: string;
  credentialKeyId: string | null;
  status: string;
  scopes: string[];
  schoolId: string;
  schoolStatus: string;
  approvalStatus: string;
  systemCode: string;
  schoolName: string;
  schoolScope: { countyId: string | null; subCountyId: string | null; wardId: string | null };
};
const ALLOWED_SCOPES = new Set(["school.profile.write", "attendance.write", "enrollment.write", "staff.write", "finance.write", "finance.transactions.write"]);

function digest(value: string): string { return createHash("sha256").update(value).digest("hex"); }
function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function safeIp(value: string): string | null { return isIP(value) ? value : null; }
function record(value: unknown): Record<string, unknown> { return value as Record<string, unknown>; }
function stringField(value: unknown, key: string): string | null {
  const field = record(value)[key];
  return typeof field === "string" && field.length ? field : null;
}
function integrationRow(value: unknown, school: SchoolRow): IntegrationRow | null {
  if (!value) return null;
  const integration = record(value);
  const id = stringField(integration, "_id");
  const clientId = stringField(integration, "clientId");
  const credentialHash = stringField(integration, "credentialHash");
  const schoolScope = { countyId: school.countyId, subCountyId: school.subCountyId, wardId: school.wardId };
  if (!id || !clientId || !credentialHash) return null;
  return {
    id, clientId, credentialHash, credentialKeyId: stringField(integration, "credentialKeyId"),
    status: String(integration.status ?? ""), scopes: Array.isArray(integration.scopes) ? integration.scopes.filter((x): x is string => typeof x === "string") : [],
    schoolId: school.id, schoolStatus: school.status, approvalStatus: school.approvalStatus,
    systemCode: String(integration.systemCode ?? ""), schoolName: school.name ?? "", schoolScope,
  };
}
function hasSchoolScope(principal: GovernmentPrincipal, school: SchoolRow): boolean {
  return principal.geographyScopes.some((scope) =>
    scope.level === "NATIONAL" ||
    (scope.level === "SCHOOL" && scope.schoolId === school.id) ||
    (scope.level === "COUNTY" && scope.countyId === school.countyId) ||
    (scope.level === "SUB_COUNTY" && scope.subCountyId === school.subCountyId) ||
    (scope.level === "WARD" && scope.wardId === school.wardId),
  );
}

function deriveSecret(secret: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(secret, salt, 64, (error, key) => error ? reject(error) : resolve(key as Buffer));
  });
}
export async function hashIntegrationSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveSecret(secret, salt);
  return "scrypt$" + salt.toString("base64url") + "$" + key.toString("base64url");
}
async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const [algorithm, saltText, hashText, extra] = stored.split("$");
  if (algorithm !== "scrypt" || !saltText || !hashText || extra !== undefined) return false;
  try {
    const expected = Buffer.from(hashText, "base64url");
    const actual = await deriveSecret(secret, Buffer.from(saltText, "base64url"));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch { return false; }
}

let m2mPrivateKey: ReturnType<typeof importPKCS8> | undefined;
function m2mKey() {
  const value = process.env.M2M_TOKEN_PRIVATE_KEY;
  if (!value) throw new Error("M2M_TOKEN_PRIVATE_KEY is required.");
  const pem = Buffer.from(value, "base64url").toString("utf8");
  if (pem.length < 80 || !pem.includes("BEGIN") || !pem.includes("KEY")) throw new Error("M2M_TOKEN_PRIVATE_KEY must be a base64url-encoded Ed25519 PEM key.");
  m2mPrivateKey ??= importPKCS8(pem, "EdDSA");
  return m2mPrivateKey;
}
function ensurePrincipal(value: unknown): GovernmentPrincipal {
  const parsed = GovernmentPrincipalSchema.safeParse(value);
  if (!parsed.success) throw new UnauthorizedException("Verified government principal is missing.");
  return parsed.data;
}

export class IntegrationService {
  constructor() {}

  async issueClientCredentials(authorization: string | undefined, form: unknown, requestIp: string) {
    await this.rateLimit("integration:token-rate:" + digest(requestIp || "unknown"), 30, 60);
    const body = typeof form === "object" && form !== null ? form as Record<string, unknown> : {};
    if (body.grant_type !== "client_credentials") throw new BadRequestException("unsupported_grant_type");
    const scopeText = typeof body.scope === "string" ? body.scope.trim() : "";
    if (Object.keys(body).some((key) => !["grant_type", "scope"].includes(key))) throw new BadRequestException("invalid_request");
    const credentials = this.parseBasic(authorization);
    await this.rateLimit("integration:client-rate:" + digest(credentials.clientId), 20, 60);
    const raw = await SchoolIntegrationModel.findOne({ clientId: credentials.clientId }).lean().exec();
    const candidate = raw ? record(raw) : null;
    const school = candidate ? await this.loadSchool(String(candidate.schoolId)) : null;
    const client = candidate && school ? integrationRow(raw, school) : null;
    const valid = client
      ? await verifySecret(credentials.clientSecret, client.credentialHash)
      : await verifySecret(credentials.clientSecret, await hashIntegrationSecret(randomBytes(32).toString("base64url")));
    const pendingProfileOnly = Boolean(school && client && client.status === "PENDING_APPROVAL" &&
      client.systemCode === "EDUCBE" && client.schoolStatus === "PENDING_VERIFICATION" &&
      ["DRAFT", "REJECTED"].includes(client.approvalStatus) && client.scopes.includes("school.profile.write"));
    if (!school || !client || !valid || (!pendingProfileOnly &&
      (client.status !== "ACTIVE" || client.schoolStatus !== "ACTIVE" || client.approvalStatus !== "APPROVED"))) {
      await this.audit(null, credentials.clientId || null, "integration.client_credentials", "school_integration", null, "DENIED", { reason: "invalid_client_or_inactive" }, requestIp, "");
      throw new UnauthorizedException("invalid_client");
    }
    const requestedScopes = pendingProfileOnly
      ? (scopeText ? [...new Set(scopeText.split(/\s+/).filter(Boolean))] : ["school.profile.write"])
      : (scopeText ? [...new Set(scopeText.split(/\s+/).filter(Boolean))] : client.scopes);
    if (!requestedScopes.length || requestedScopes.some((scope) => !ALLOWED_SCOPES.has(scope) || !client.scopes.includes(scope))) {
      throw new BadRequestException("invalid_scope");
    }
    if (pendingProfileOnly && requestedScopes.some((scope) => scope !== "school.profile.write")) {
      throw new UnauthorizedException("invalid_client");
    }
    const issuer = process.env.M2M_TOKEN_ISSUER?.trim() || "edumonitor-integration-service";
    const token = await new SignJWT({
      scope: requestedScopes.join(" "),
      integration_id: client.id,
      school_id: client.schoolId,
      system_code: client.systemCode,
    })
      .setProtectedHeader({ alg: "EdDSA", typ: "JWT", kid: "m2m-ed25519-v1" })
      .setIssuer(issuer).setSubject(client.clientId).setAudience("edumonitor-api")
      .setIssuedAt().setExpirationTime("15m").sign(await m2mKey());
    await SchoolIntegrationModel.updateOne({ _id: client.id }, { $set: {
      lastAuthenticatedAt: new Date(), lastHealthCheckedAt: new Date(), healthStatus: "HEALTHY", healthErrorSummary: null,
      schoolName: school.name ?? "", schoolScope: { countyId: school.countyId, subCountyId: school.subCountyId, wardId: school.wardId },
      schoolStatus: school.status, approvalStatus: school.approvalStatus,
    } }).exec();
    await this.audit(null, client.clientId, "integration.client_credentials", "school_integration", client.id, "SUCCESS", { scopes: requestedScopes }, requestIp, "");
    return { access_token: token, token_type: "Bearer", expires_in: 900, scope: requestedScopes.join(" ") };
  }

  async provision(value: unknown, actorValue: unknown, metadata: RequestMetadata) {
    const parsed = CreateIntegrationSchema.safeParse(value);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    if (parsed.data.scopes.some((scope) => !ALLOWED_SCOPES.has(scope))) throw new BadRequestException("Unsupported integration scope.");
    const actor = ensurePrincipal(actorValue);
    const school = await this.loadSchool(parsed.data.schoolId);
    if (!school) throw new NotFoundException("School not found.");
    if (school.status !== "ACTIVE" || school.approvalStatus !== "APPROVED") throw new ConflictException("An approved, active school is required before provisioning an integration.");
    if (!hasSchoolScope(actor, school)) throw new ForbiddenException("The school is outside the actor's assigned geography.");
    const clientId = "edm_" + randomBytes(18).toString("base64url");
    const clientSecret = randomBytes(32).toString("base64url");
    const keyId = "cred_" + randomBytes(12).toString("base64url");
    const credentialHash = await hashIntegrationSecret(clientSecret);
    try {
      const integration = new SchoolIntegrationModel({
        _id: randomUUID(), schoolId: school.id, schoolName: school.name ?? "",
        schoolScope: { countyId: school.countyId, subCountyId: school.subCountyId, wardId: school.wardId },
        systemCode: parsed.data.systemCode, clientId, credentialHash, credentialKeyId: keyId,
        schoolStatus: school.status, approvalStatus: school.approvalStatus,
        status: "PENDING_APPROVAL", scopes: parsed.data.scopes,
      });
      await integration.save();
      await this.audit(actor.userId, null, "integration.provision", "school_integration", String(integration._id),
        "SUCCESS", { schoolId: school.id, systemCode: parsed.data.systemCode, scopes: parsed.data.scopes }, metadata.sourceIp, metadata.userAgent);
      return { id: String(integration._id), schoolId: school.id, systemCode: parsed.data.systemCode, clientId, clientSecret, scopes: parsed.data.scopes, status: "PENDING_APPROVAL", secretShownOnce: true };
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === 11000) {
        throw new ConflictException("An integration for this system is already provisioned for the school.");
      }
      throw error;
    }
  }

  async list(actorValue: unknown) {
    const actor = ensurePrincipal(actorValue);
    const integrationsRaw = await SchoolIntegrationModel.find().sort({ createdAt: -1 }).limit(500).lean().exec();
    const schoolIds = [...new Set(integrationsRaw.map((raw) => String(record(raw).schoolId)).filter(Boolean))];
    if (!schoolIds.length) return [];
    const currentSchools = await SchoolModel.find({ $and: [
      schoolRecordScopeFilter(actor.geographyScopes), { _id: { $in: schoolIds } },
    ] }).lean().exec();
    const visibleSchools = new Map(currentSchools.map((raw) => {
      const row = record(raw);
      return [String(row._id), {
        id: String(row._id), name: typeof row.name === "string" ? row.name : null,
        officialCode: typeof row.officialCode === "string" ? row.officialCode : null,
        status: String(row.status ?? ""), approvalStatus: String(row.approvalStatus ?? ""),
        countyId: typeof row.countyId === "string" ? row.countyId : null,
        subCountyId: typeof row.subCountyId === "string" ? row.subCountyId : null,
        wardId: typeof row.wardId === "string" ? row.wardId : null,
      } satisfies SchoolRow];
    }));
    const integrations = integrationsRaw.flatMap((raw) => {
      const row = record(raw);
      const school = visibleSchools.get(String(row.schoolId));
      if (!school) return [];
      return [{
        id: String(row._id), schoolId: school.id, schoolName: school.name ?? String(row.schoolName ?? ""),
        schoolStatus: school.status, schoolApprovalStatus: school.approvalStatus,
        systemCode: String(row.systemCode), status: String(row.status), scopes: Array.isArray(row.scopes) ? row.scopes : [],
        lastAuthenticatedAt: row.lastAuthenticatedAt ?? null, lastHealthCheckedAt: row.lastHealthCheckedAt ?? null,
        healthStatus: String(row.healthStatus ?? "UNKNOWN"), healthErrorSummary: row.healthErrorSummary ?? null, createdAt: row.createdAt,
      }];
    });
    const ids = integrations.map((item) => item.id);
    if (!ids.length) return [];
    const [syncRaw, webhookRaw] = await Promise.all([
      SyncLogModel.aggregate([
        { $match: { integrationId: { $in: ids } } },
        { $sort: { startedAt: -1, _id: -1 } },
        { $group: { _id: "$integrationId", row: { $first: "$$ROOT" } } },
        { $replaceRoot: { newRoot: "$row" } },
      ]).exec(),
      WebhookEndpointModel.aggregate([
        { $match: { integrationId: { $in: ids } } },
        { $sort: { createdAt: -1, _id: -1 } },
        { $group: { _id: "$integrationId", items: { $push: {
          id: "$_id", endpointUrl: "$endpointUrl", status: "$status",
          subscribedEvents: "$subscribedEvents", verifiedAt: "$verifiedAt",
        } } } },
        { $project: { items: { $slice: ["$items", 50] } } },
      ]).exec(),
    ]);
    const latestSync = new Map<string, Record<string, unknown>>();
    for (const raw of syncRaw) { const row = record(raw); latestSync.set(String(row.integrationId), row); }
    const hooksByIntegration = new Map<string, Record<string, unknown>[]>();
    for (const raw of webhookRaw) {
      const row = record(raw);
      hooksByIntegration.set(String(row._id), Array.isArray(row.items) ? row.items.map(record) : []);
    }
    return integrations.map((integration) => {
      const sync = latestSync.get(integration.id);
      return {
        ...integration,
        lastSyncStatus: sync ? sync.status : null, lastSyncAt: sync ? sync.startedAt : null,
        lastSyncAccepted: sync ? sync.recordsAccepted : null, lastSyncRejected: sync ? sync.recordsRejected : null,
        webhookEndpoints: hooksByIntegration.get(integration.id) ?? [],
      };
    });
  }

  async searchEligibleSchools(searchValue: unknown, actorValue: unknown) {
    const parsed = IntegrationSchoolSearchQuerySchema.safeParse({ search: searchValue });
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const actor = ensurePrincipal(actorValue);
    const search = new RegExp(escapeRegex(parsed.data.search), "i");
    const rows = await SchoolModel.find({ $and: [
      schoolRecordScopeFilter(actor.geographyScopes),
      { status: "ACTIVE", approvalStatus: "APPROVED" },
      { $or: [{ name: search }, { officialCode: search }] },
    ] }).sort({ name: 1, _id: 1 }).limit(25).lean().exec();
    const countyIds = [...new Set(rows.map((row) => String(record(row).countyId ?? "")).filter(Boolean))];
    const counties = await CountyModel.find({ _id: { $in: countyIds } }).select("_id name").lean().exec();
    const countyNames = new Map(counties.map((raw) => {
      const row = record(raw);
      return [String(row._id), String(row.name ?? "")];
    }));
    return rows.map((raw) => {
      const row = record(raw);
      return {
        id: String(row._id), name: String(row.name),
        officialCode: typeof row.officialCode === "string" ? row.officialCode : null,
        countyName: countyNames.get(String(row.countyId)) ?? null,
      };
    });
  }

  async approve(id: string, actorValue: unknown, metadata: RequestMetadata) {
    const actor = ensurePrincipal(actorValue);
    const integration = await this.getScopedIntegration(id, actor);
    const school = await this.loadSchool(integration.schoolId);
    if (!school) throw new NotFoundException("The linked school was not found.");
    if (school.status !== "ACTIVE" || school.approvalStatus !== "APPROVED") {
      throw new ConflictException("Approve the school in the school registry first. Its integration will activate after the school is approved.");
    }
    const result = await SchoolIntegrationModel.updateOne(
      { _id: id, status: "PENDING_APPROVAL" },
      { $set: {
        status: "ACTIVE", schoolStatus: "ACTIVE", approvalStatus: "APPROVED",
        approvedBy: actor.userId, approvedAt: new Date(),
      } },
    ).exec();
    if (result.matchedCount === 0) throw new ConflictException("Only pending integrations can be approved.");
    await this.audit(actor.userId, null, "integration.approve", "school_integration", id, "SUCCESS", { schoolId: integration.schoolId }, metadata.sourceIp, metadata.userAgent);
    return { id, status: "ACTIVE" };
  }

  async revoke(id: string, actorValue: unknown, metadata: RequestMetadata) {
    const actor = ensurePrincipal(actorValue);
    await this.getScopedIntegration(id, actor);
    const result = await SchoolIntegrationModel.updateOne({ _id: id, status: { $ne: "REVOKED" } }, { $set: { status: "REVOKED" } }).exec();
    if (result.matchedCount === 0) throw new ConflictException("Integration is already revoked.");
    await WebhookEndpointModel.updateMany({ integrationId: id, status: { $ne: "REVOKED" } }, { $set: { status: "REVOKED" } }).exec();
    await this.audit(actor.userId, null, "integration.revoke", "school_integration", id, "SUCCESS", {}, metadata.sourceIp, metadata.userAgent);
    return { id, status: "REVOKED" };
  }

  async rotate(id: string, actorValue: unknown, metadata: RequestMetadata) {
    const actor = ensurePrincipal(actorValue);
    const integration = await this.getScopedIntegration(id, actor);
    if (integration.status === "REVOKED") throw new ConflictException("Revoked integrations cannot be rotated.");
    const secret = randomBytes(32).toString("base64url");
    const keyId = "cred_" + randomBytes(12).toString("base64url");
    const hashed = await hashIntegrationSecret(secret);
    await withMongoTransaction(async (session) => {
      const updated = await SchoolIntegrationModel.updateOne({ _id: id, status: { $ne: "REVOKED" } }, {
        $set: { credentialHash: hashed, credentialKeyId: keyId },
      }, { session }).exec();
      if (updated.matchedCount !== 1) throw new ConflictException("Revoked integrations cannot be rotated.");
      await IntegrationCredentialRotationModel.create([{
        integrationId: id, previousKeyId: integration.credentialKeyId, newKeyId: keyId,
        rotatedBy: actor.userId, reason: "Operator-initiated credential rotation",
      }], { session });
    });
    await this.audit(actor.userId, null, "integration.rotate_credentials", "school_integration", id, "SUCCESS", {}, metadata.sourceIp, metadata.userAgent);
    return { id, clientId: integration.clientId, clientSecret: secret, secretShownOnce: true };
  }

  async registerWebhook(id: string, value: unknown, actorValue: unknown, metadata: RequestMetadata) {
    const parsed = CreateWebhookSchema.safeParse(value);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const actor = ensurePrincipal(actorValue);
    const integration = await this.getScopedIntegration(id, actor);
    if (integration.status !== "ACTIVE") throw new ConflictException("Approve the integration before adding a callback.");
    const endpoint = await this.resolveCallback(parsed.data);
    const verificationToken = randomBytes(32).toString("base64url");
    const secret = randomBytes(32).toString("base64url");
    const encrypted = encryptWebhookSecret(secret);
    const webhookId = randomUUID();
    const hook = new WebhookEndpointModel({
      _id: webhookId, integrationId: id, endpointUrl: endpoint.url.toString(),
      secretFingerprint: digest(secret), secretCiphertext: encrypted.ciphertext, secretKeyId: encrypted.keyId,
      subscribedEvents: parsed.data.subscribedEvents, status: "PENDING_VERIFICATION",
      verificationTokenHash: digest(verificationToken), verificationExpiresAt: new Date(Date.now() + 15 * 60_000),
      registeredBy: actor.userId,
    });
    try { await hook.save(); } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === 11000) {
        throw new ConflictException("This callback URL is already registered for the integration.");
      }
      throw error;
    }
    const verified = await requestPinnedChallenge(endpoint, verificationToken);
    if (verified) await WebhookEndpointModel.updateOne({ _id: webhookId, status: "PENDING_VERIFICATION" }, {
      $set: { status: "ACTIVE", verifiedAt: new Date(), verificationTokenHash: null, verificationExpiresAt: null },
    }).exec();
    await this.audit(actor.userId, null, "integration.webhook.register", "webhook_endpoint", webhookId,
      verified ? "SUCCESS" : "FAILURE", { integrationId: id, verified }, metadata.sourceIp, metadata.userAgent);
    return { id: webhookId, endpointUrl: endpoint.url.toString(), status: verified ? "ACTIVE" : "PENDING_VERIFICATION", secret, secretShownOnce: true };
  }

  async verifyWebhook(id: string, webhookId: string, actorValue: unknown, metadata: RequestMetadata) {
    const actor = ensurePrincipal(actorValue);
    await this.getScopedIntegration(id, actor);
    const hook = await WebhookEndpointModel.findOne({ _id: webhookId, integrationId: id, status: "PENDING_VERIFICATION" }).lean().exec();
    if (!hook) throw new NotFoundException("Pending webhook endpoint not found.");
    const now = new Date();
    const endpoint = await this.resolveCallback({ endpointUrl: String(record(hook).endpointUrl), subscribedEvents: [] });
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now.getTime() + 15 * 60_000);
    await WebhookEndpointModel.updateOne({ _id: webhookId, status: "PENDING_VERIFICATION" }, {
      $set: { verificationTokenHash: digest(token), verificationExpiresAt: expiresAt },
    }).exec();
    const verified = await requestPinnedChallenge(endpoint, token);
    const activated = verified && Date.now() < expiresAt.getTime();
    if (activated) {
      await WebhookEndpointModel.updateOne({ _id: webhookId, status: "PENDING_VERIFICATION", verificationTokenHash: digest(token) }, {
        $set: { status: "ACTIVE", verifiedAt: new Date(), verificationTokenHash: null, verificationExpiresAt: null },
      }).exec();
    }
    await this.audit(actor.userId, null, "integration.webhook.verify", "webhook_endpoint", webhookId,
      activated ? "SUCCESS" : "FAILURE", { integrationId: id }, metadata.sourceIp, metadata.userAgent);
    return { id: webhookId, status: activated ? "ACTIVE" : "PENDING_VERIFICATION" };
  }

  private async loadSchool(id: string): Promise<SchoolRow | null> {
    const raw = await SchoolModel.findById(id).lean().exec();
    if (!raw) return null;
    const row = record(raw);
    return {
      id: String(row._id), name: typeof row.name === "string" ? row.name : null,
      officialCode: typeof row.officialCode === "string" ? row.officialCode : null,
      status: String(row.status ?? ""), approvalStatus: String(row.approvalStatus ?? ""),
      countyId: typeof row.countyId === "string" ? row.countyId : null,
      subCountyId: typeof row.subCountyId === "string" ? row.subCountyId : null,
      wardId: typeof row.wardId === "string" ? row.wardId : null,
    };
  }

  private async resolveCallback(input: CreateWebhookInput): Promise<{ url: URL; address: string; family: number }> {
    const normalized = new URL(input.endpointUrl);
    if (normalized.search || normalized.hash) throw new BadRequestException("Webhook endpoints cannot include query strings or fragments.");
    try { return await publicHttpsEndpoint(normalized.toString()); }
    catch (error) { throw new BadRequestException(error instanceof Error ? error.message : "Invalid webhook endpoint."); }
  }

  private async getScopedIntegration(id: string, actor: GovernmentPrincipal): Promise<IntegrationRow> {
    const raw = await SchoolIntegrationModel.findById(id).lean().exec();
    if (!raw) throw new NotFoundException("Integration not found.");
    const candidate = record(raw);
    const school = await this.loadSchool(String(candidate.schoolId));
    if (!school || !hasSchoolScope(actor, school)) throw new NotFoundException("Integration not found in the actor's assigned geography.");
    const integration = integrationRow(raw, school);
    if (!integration) throw new NotFoundException("Integration not found.");
    return integration;
  }

  private parseBasic(header: string | undefined): { clientId: string; clientSecret: string } {
    if (!header || !header.startsWith("Basic ")) throw new UnauthorizedException("invalid_client");
    const encoded = header.slice(6);
    if (!/^[A-Za-z0-9+/]+=*$/.test(encoded)) throw new UnauthorizedException("invalid_client");
    const decoded = Buffer.from(encoded, "base64").toString("utf8");
    if (Buffer.from(decoded, "utf8").toString("base64").replace(/=+$/, "") !== encoded.replace(/=+$/, "")) throw new UnauthorizedException("invalid_client");
    const separator = decoded.indexOf(":");
    if (separator < 1 || separator === decoded.length - 1) throw new UnauthorizedException("invalid_client");
    return { clientId: decoded.slice(0, separator), clientSecret: decoded.slice(separator + 1) };
  }

  private async rateLimit(key: string, limit: number, seconds: number): Promise<void> {
    const count = await consumeMongoRateLimit(key, limit, seconds);
    if (count > limit) throw new ForbiddenException("rate_limit_exceeded");
  }

  private async audit(
    actorId: string | null, actorClientId: string | null, action: string, resourceType: string, resourceId: string | null,
    outcome: "SUCCESS" | "DENIED" | "FAILURE", details: Record<string, unknown>, sourceIp: string, userAgent: string,
  ): Promise<void> {
    await AuditLogModel.create({
      actorUserId: actorId, actorClientId, action, resourceType, resourceId, outcome,
      sourceIp: safeIp(sourceIp), userAgent: userAgent.slice(0, 512), details,
    });
  }
}
