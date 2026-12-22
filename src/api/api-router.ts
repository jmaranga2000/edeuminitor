import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { after } from "next/server";
import { z } from "zod";
import {
  AttendanceIngestionSchema,
  CreateSchoolSchema,
  EnrollmentIngestionSchema,
  FeeStructureIngestionSchema,
  FinanceSummaryIngestionSchema,
  FinanceTransactionIngestionSchema,
  GeoSchoolQuerySchema,
  MonitoringListQuerySchema,
  SchoolProfileIngestionSchema,
  SchoolListQuerySchema,
  SchoolReviewDecisionSchema,
  StaffAttendanceIngestionSchema,
  StaffIngestionSchema,
  UpdateSchoolSchema,
  type MonitoringListQuery,
} from "../shared/contracts/index";
import {
  GovernmentPrincipalSchema,
  type GovernmentPrincipal,
  type MachineIntegrationPrincipal,
} from "../shared/auth/index";
import { consumeMongoRateLimit, initializeMongo } from "../shared/database/index";
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "../shared/http/errors";
import { verifyMachineAccessToken } from "../shared/auth/machine-token";
import { GovernmentAuthService } from "./auth/government-auth.service";
import { AdminUsersService } from "./admin-users.service";
import { AttendanceService } from "../domains/attendance/attendance.service";
import { EnrollmentService } from "../domains/enrollment/enrollment.service";
import { FinanceService } from "../domains/finance/finance.service";
import { IntegrationService } from "../domains/integration/integration.service";
import { SchoolRegistryService } from "../domains/school-registry/school-registry.service";
import { GeospatialService } from "../domains/geospatial/geospatial.service";
import { StaffService } from "../domains/staff/staff.service";
import { publishPendingMongoOutbox } from "../workers/event-ingestion/managed-queue";

const services = {
  auth: new GovernmentAuthService(),
  users: new AdminUsersService(),
  attendance: new AttendanceService(),
  enrollment: new EnrollmentService(),
  finance: new FinanceService(),
  integrations: new IntegrationService(),
  schools: new SchoolRegistryService(),
  geography: new GeospatialService(),
  staff: new StaffService(),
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
const DeveloperSandboxEndpointSchema = z.enum([
  "school-profile",
  "attendance",
  "enrollment",
  "staff-attendance",
  "staff",
  "fee-structures",
  "finance-transactions",
  "finance-summaries",
]);
const DeveloperSandboxValidationSchema = z.object({
  endpoint: DeveloperSandboxEndpointSchema,
  payload: z.unknown().refine((value) => value !== undefined, "A JSON payload is required."),
}).strict();
const UuidSchema = z.string().uuid();

type AuthSession = NonNullable<Awaited<ReturnType<GovernmentAuthService["resolveSession"]>>>;
type ApiRoute = {
  method: string;
  path: RegExp;
  public?: boolean;
  permission?: string;
  machineScope?: string;
  publishOutbox?: boolean;
  handle: (context: ApiContext, match: RegExpMatchArray) => Promise<unknown> | unknown;
};

type ApiContext = {
  request: Request;
  url: URL;
  path: string;
  session: AuthSession | null;
  principal: unknown;
  machinePrincipal?: MachineIntegrationPrincipal;
  headers: Headers;
  cookies: string[];
  status: number;
  jsonBody(maxBytes?: number): Promise<unknown>;
  formBody(): Promise<Record<string, string>>;
  query(): Record<string, string | string[]>;
};

let initialization: Promise<void> | undefined;

async function initializeApi(): Promise<void> {
  if (!initialization) {
    initialization = (async () => {
      const trustProxy = process.env.TRUST_PROXY_HOPS;
      if (trustProxy) {
        const hops = Number(trustProxy);
        if (!Number.isSafeInteger(hops) || hops < 1 || hops > 5) {
          throw new Error("TRUST_PROXY_HOPS must be between 1 and 5.");
        }
      }
      await initializeMongo("edumonitor-next-api");
    })().catch((error: unknown) => {
      initialization = undefined;
      throw error;
    });
  }
  await initialization;
}

function readCookie(header: string | null, name: string): string | undefined {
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

function sessionCookies(session: { sessionId: string; csrfToken: string; expiresIn: number }): string[] {
  return [
    cookie("edumonitor_session", session.sessionId, {
      maxAge: session.expiresIn,
      httpOnly: true,
      secure: secureCookie(),
    }),
    cookie("edumonitor_csrf", session.csrfToken, {
      maxAge: session.expiresIn,
      secure: secureCookie(),
    }),
  ];
}

function clearSessionCookies(): string[] {
  return [
    cookie("edumonitor_session", "", { maxAge: 0, httpOnly: true, secure: secureCookie() }),
    cookie("edumonitor_csrf", "", { maxAge: 0, secure: secureCookie() }),
  ];
}

function requestIp(request: Request): string {
  if (process.env.VERCEL) {
    const vercelAddress = request.headers.get("x-vercel-forwarded-for") ??
      request.headers.get("x-forwarded-for") ??
      "";
    const address = vercelAddress.split(",")[0]?.trim();
    return address && isIP(address) !== 0 ? address : "unknown";
  }
  const configuredHops = process.env.TRUST_PROXY_HOPS;
  if (!configuredHops) return "unknown";
  const hops = Number(configuredHops);
  const addresses = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((address) => address.trim())
    .filter((address) => isIP(address) !== 0);
  const address = addresses[addresses.length - hops];
  return address ?? "unknown";
}

function userAgent(request: Request): string {
  return request.headers.get("user-agent") ?? "";
}

function requestMetadata(request: Request) {
  return { sourceIp: requestIp(request), userAgent: userAgent(request) };
}

function safeTokenEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function actor(context: ApiContext): GovernmentPrincipal {
  const parsed = GovernmentPrincipalSchema.safeParse(context.principal);
  if (!parsed.success) throw new BadRequestException("Verified principal context is missing.");
  return parsed.data;
}

function queryAs<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
  return parsed.data;
}

function queryList(context: ApiContext): MonitoringListQuery {
  return queryAs(MonitoringListQuerySchema, context.query());
}

function uuid(value: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new BadRequestException("Validation failed (uuid is expected)");
  return parsed.data;
}

function assertPortalOrigin(request: Request): void {
  const expectedOrigin = process.env.GOVERNMENT_PORTAL_ORIGIN;
  if (!expectedOrigin || request.headers.get("origin") !== expectedOrigin) {
    throw new ForbiddenException("The sign-in request origin is invalid.");
  }
}

function setNoStore(context: ApiContext): void {
  context.headers.set("cache-control", "no-store");
}

function setSession(context: ApiContext, result: { sessionId: string; csrfToken: string; expiresIn: number }): void {
  context.cookies.push(...sessionCookies(result));
}

function publicRoute(path: string): boolean {
  return path === "auth/login" ||
    path === "auth/session" ||
    path === "auth/logout" ||
    path === "auth/token" ||
    path === "health/live" ||
    path.startsWith("ingestion/");
}

async function authorize(context: ApiContext, route: ApiRoute): Promise<void> {
  if (route.machineScope) {
    const authorization = context.request.headers.get("authorization");
    const match = authorization ? /^Bearer ([A-Za-z0-9._-]{20,8192})$/.exec(authorization) : null;
    if (!match?.[1]) throw new UnauthorizedException("A valid machine bearer token is required.");
    try {
      context.machinePrincipal = await verifyMachineAccessToken(match[1], route.machineScope);
    } catch (error: unknown) {
      if (error instanceof Error && error.message.includes("required scope")) {
        throw new ForbiddenException("The integration token does not grant this operation.");
      }
      throw new UnauthorizedException("The integration token is invalid or expired.");
    }
    const configuredLimit = Number(process.env.INTEGRATION_INGESTION_RATE_LIMIT ?? 120);
    const limit = Number.isSafeInteger(configuredLimit) && configuredLimit >= 1 && configuredLimit <= 100_000
      ? configuredLimit
      : 120;
    let count: number;
    try {
      count = await consumeMongoRateLimit("integration:ingestion-rate:" + context.machinePrincipal.integrationId, limit, 60);
    } catch {
      throw new ServiceUnavailableException("Integration ingestion rate limiting is temporarily unavailable.");
    }
    if (!Number.isFinite(count) || count > limit) {
      throw new HttpException("Integration ingestion rate limit exceeded.", 429, "Too Many Requests");
    }
    return;
  }

  if (route.public || publicRoute(context.path)) return;
  const parsed = GovernmentPrincipalSchema.safeParse(context.principal);
  if (!parsed.success) throw new UnauthorizedException("A verified government principal is required.");

  const path = context.path;
  const isPasswordSetup = path === "auth/change-password";
  const isMfaSetup = path === "auth/mfa/setup" || path === "auth/mfa/verify";
  const isSession = path === "auth/session";
  const isLogout = path === "auth/logout";
  if (context.session?.mustChangePassword && !(isPasswordSetup || isSession || isLogout)) {
    throw new ForbiddenException("Change the temporary password before using the portal.");
  }
  if (context.session?.mfaRequired && !(isPasswordSetup || isMfaSetup || isSession || isLogout)) {
    throw new ForbiddenException("Complete authenticator verification before using the portal.");
  }
  if (context.session && route.permission &&
    ["users.manage", "integrations.manage", "platform.configuration.manage"].includes(route.permission) &&
    !context.session.mfaVerified) {
    throw new ForbiddenException("This administrative action requires an MFA-verified session.");
  }
  if (context.session && ["POST", "PUT", "PATCH", "DELETE"].includes(context.request.method.toUpperCase())) {
    const expectedOrigin = process.env.GOVERNMENT_PORTAL_ORIGIN;
    const csrfCookie = readCookie(context.request.headers.get("cookie"), "edumonitor_csrf");
    const csrfHeader = context.request.headers.get("x-csrf-token");
    if (!expectedOrigin || context.request.headers.get("origin") !== expectedOrigin ||
      !csrfCookie || !csrfHeader || !safeTokenEqual(csrfCookie, csrfHeader) ||
      !context.session.csrfToken || !safeTokenEqual(context.session.csrfToken, csrfHeader)) {
      throw new ForbiddenException("The session origin or CSRF token is invalid.");
    }
  }
  context.principal = parsed.data;
  if (route.permission && !parsed.data.permissions.includes(route.permission)) {
    throw new ForbiddenException("The principal does not have the required permission.");
  }
}

function routes(): ApiRoute[] {
  return [
    {
      method: "POST", path: /^auth\/login$/, public: true,
      handle: async (context) => {
        assertPortalOrigin(context.request);
        const parsed = LoginSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        const previousSession = readCookie(context.request.headers.get("cookie"), "edumonitor_session");
        if (previousSession) await services.auth.logout(previousSession);
        const result = await services.auth.login(
          parsed.data.email,
          parsed.data.password,
          parsed.data.totpCode,
          parsed.data.returnTo,
          requestIp(context.request),
          userAgent(context.request),
        );
        setSession(context, result);
        setNoStore(context);
        return {
          returnTo: result.returnTo,
          mustChangePassword: result.mustChangePassword,
          mfaSetupRequired: result.mfaSetupRequired,
        };
      },
    },
    {
      method: "GET", path: /^auth\/session$/, public: true,
      handle: (context) => {
        if (!context.session || !context.principal) {
          throw new UnauthorizedException("Sign in to continue.");
        }
        setNoStore(context);
        return {
          user: {
            userId: context.session.principal.userId,
            displayName: context.session.displayName,
            email: context.session.email,
          },
          principal: context.principal,
          csrfToken: context.session.csrfToken,
          expiresAt: context.session.expiresAt,
          mustChangePassword: context.session.mustChangePassword,
          mfaSetupRequired: context.session.mfaSetupRequired,
          mfaRequired: context.session.mfaRequired,
          mfaVerified: context.session.mfaVerified,
        };
      },
    },
    {
      method: "POST", path: /^auth\/change-password$/,
      handle: async (context) => {
        const parsed = ChangePasswordSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new ForbiddenException(parsed.error.flatten());
        const result = await services.auth.changePassword(
          readCookie(context.request.headers.get("cookie"), "edumonitor_session"),
          parsed.data.newPassword,
          requestIp(context.request),
          userAgent(context.request),
        );
        setSession(context, result);
        setNoStore(context);
        return { mustChangePassword: false, mfaSetupRequired: result.mfaSetupRequired };
      },
    },
    {
      method: "POST", path: /^auth\/mfa\/setup$/,
      handle: async (context) => {
        const result = await services.auth.beginMfaEnrollment(
          readCookie(context.request.headers.get("cookie"), "edumonitor_session"),
        );
        setNoStore(context);
        return result;
      },
    },
    {
      method: "POST", path: /^auth\/mfa\/verify$/,
      handle: async (context) => {
        const parsed = MfaVerificationSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new ForbiddenException(parsed.error.flatten());
        const result = await services.auth.verifyMfaEnrollment(
          readCookie(context.request.headers.get("cookie"), "edumonitor_session"),
          parsed.data.code,
          requestIp(context.request),
          userAgent(context.request),
        );
        setSession(context, result);
        setNoStore(context);
        return { mfaVerified: true };
      },
    },
    {
      method: "POST", path: /^auth\/logout$/, public: true,
      handle: async (context) => {
        assertPortalOrigin(context.request);
        const sessionId = readCookie(context.request.headers.get("cookie"), "edumonitor_session");
        if (sessionId) {
          const activeSession = await services.auth.resolveSession(sessionId);
          if (activeSession) {
            const cookieToken = readCookie(context.request.headers.get("cookie"), "edumonitor_csrf");
            const headerToken = context.request.headers.get("x-csrf-token") ?? undefined;
            if (!(await services.auth.hasValidCsrf(sessionId, cookieToken, headerToken))) {
              throw new ForbiddenException("The session CSRF token is invalid.");
            }
            await services.auth.logout(sessionId);
          }
        }
        context.cookies.push(...clearSessionCookies());
        setNoStore(context);
        context.status = 200;
        return { logoutUrl: "/login" };
      },
    },
    {
      method: "POST", path: /^auth\/token$/, public: true,
      handle: async (context) => {
        setNoStore(context);
        context.headers.set("pragma", "no-cache");
        const contentType = context.request.headers.get("content-type") ?? "";
        if (!contentType.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
          context.status = 400;
          return { error: "invalid_request", error_description: "Expected form encoded OAuth client credentials." };
        }
        try {
          const result = await services.integrations.issueClientCredentials(
            context.request.headers.get("authorization") ?? undefined,
            await context.formBody(),
            requestIp(context.request),
          );
          context.status = 200;
          return result;
        } catch (error: unknown) {
          const status = typeof error === "object" && error !== null && "status" in error
            ? Number((error as { status: unknown }).status)
            : 500;
          const message = error instanceof Error ? error.message : "temporarily_unavailable";
          const oauthError = message === "invalid_client" ? "invalid_client" :
            message === "invalid_scope" ? "invalid_scope" :
              message === "unsupported_grant_type" ? "unsupported_grant_type" :
                message === "invalid_request" ? "invalid_request" :
                  status === 403 ? "temporarily_unavailable" : "server_error";
          context.status = status >= 400 && status <= 599 ? status : 500;
          return { error: oauthError };
        }
      },
    },
    { method: "GET", path: /^health\/live$/, public: true, handle: () => ({ status: "ok" }) },

    { method: "GET", path: /^admin\/users$/, permission: "users.manage", handle: (context) => services.users.list(actor(context)) },
    { method: "POST", path: /^admin\/users$/, permission: "users.manage", handle: async (context) => services.users.create(await context.jsonBody(), actor(context), requestMetadata(context.request)) },
    {
      method: "POST", path: /^admin\/users\/([^/]+)\/reset-password$/, permission: "users.manage",
      handle: (context, match) => services.users.resetPassword(uuid(match[1]!), actor(context), requestMetadata(context.request)),
    },
    {
      method: "PATCH", path: /^admin\/users\/([^/]+)\/access$/, permission: "users.manage",
      handle: async (context, match) => services.users.updateAccess(uuid(match[1]!), await context.jsonBody(), actor(context), requestMetadata(context.request)),
    },

    { method: "GET", path: /^admin\/schools$/, permission: "schools.read", handle: (context) => services.schools.list(queryAs(SchoolListQuerySchema, context.query()), actor(context)) },
    { method: "POST", path: /^admin\/schools$/, permission: "schools.manage", handle: async (context) => services.schools.create(queryAs(CreateSchoolSchema, await context.jsonBody()), actor(context)) },
    {
      method: "GET", path: /^admin\/schools\/([^/]+)$/, permission: "schools.read",
      handle: (context, match) => services.schools.getById(uuid(match[1]!), actor(context)),
    },
    {
      method: "PATCH", path: /^admin\/schools\/([^/]+)$/, permission: "schools.manage",
      handle: async (context, match) => services.schools.update(
        uuid(match[1]!),
        queryAs(UpdateSchoolSchema, await context.jsonBody()),
        actor(context),
      ),
    },
    {
      method: "POST", path: /^admin\/schools\/([^/]+)\/submit-for-approval$/, permission: "schools.manage", publishOutbox: true,
      handle: (context, match) => services.schools.submitForApproval(uuid(match[1]!), actor(context)),
    },
    {
      method: "POST", path: /^admin\/schools\/([^/]+)\/approve$/, permission: "schools.approve", publishOutbox: true,
      handle: async (context, match) => services.schools.approve(
        uuid(match[1]!),
        queryAs(SchoolReviewDecisionSchema, await context.jsonBody()),
        actor(context),
      ),
    },
    {
      method: "POST", path: /^admin\/schools\/([^/]+)\/reject$/, permission: "schools.approve", publishOutbox: true,
      handle: async (context, match) => services.schools.reject(
        uuid(match[1]!),
        queryAs(SchoolReviewDecisionSchema, await context.jsonBody()),
        actor(context),
      ),
    },

    { method: "GET", path: /^geo\/counties$/, permission: "geography.read", handle: (context) => services.geography.counties(actor(context)) },
    {
      method: "GET", path: /^geo\/counties\/([^/]+)\/summary$/, permission: "geography.read",
      handle: (context, match) => services.geography.summary("COUNTY", uuid(match[1]!), actor(context)),
    },
    {
      method: "GET", path: /^geo\/counties\/([^/]+)\/sub-counties$/, permission: "geography.read",
      handle: (context, match) => services.geography.subCounties(uuid(match[1]!), actor(context)),
    },
    {
      method: "GET", path: /^geo\/sub-counties\/([^/]+)\/summary$/, permission: "geography.read",
      handle: (context, match) => services.geography.summary("SUB_COUNTY", uuid(match[1]!), actor(context)),
    },
    {
      method: "GET", path: /^geo\/sub-counties\/([^/]+)\/wards$/, permission: "geography.read",
      handle: (context, match) => services.geography.wards(uuid(match[1]!), actor(context)),
    },
    {
      method: "GET", path: /^geo\/wards\/([^/]+)\/summary$/, permission: "geography.read",
      handle: (context, match) => services.geography.summary("WARD", uuid(match[1]!), actor(context)),
    },
    {
      method: "GET", path: /^geo\/schools$/, permission: "schools.read",
      handle: (context) => services.geography.schools(queryAs(GeoSchoolQuerySchema, context.query()), actor(context)),
    },
    {
      method: "GET", path: /^geo\/counties\/([^/]+)\/schools$/, permission: "schools.read",
      handle: (context, match) => services.geography.schools(
        queryAs(GeoSchoolQuerySchema, { ...context.query(), countyId: uuid(match[1]!) }),
        actor(context),
      ),
    },
    {
      method: "GET", path: /^geo\/sub-counties\/([^/]+)\/schools$/, permission: "schools.read",
      handle: (context, match) => services.geography.schools(
        queryAs(GeoSchoolQuerySchema, { ...context.query(), subCountyId: uuid(match[1]!) }),
        actor(context),
      ),
    },
    {
      method: "GET", path: /^geo\/wards\/([^/]+)\/schools$/, permission: "schools.read",
      handle: (context, match) => services.geography.schools(
        queryAs(GeoSchoolQuerySchema, { ...context.query(), wardId: uuid(match[1]!) }),
        actor(context),
      ),
    },

    { method: "GET", path: /^admin\/integrations$/, permission: "integrations.read", handle: (context) => services.integrations.list(context.principal) },
    {
      method: "GET", path: /^admin\/integrations\/schools$/, permission: "integrations.manage",
      handle: (context) => services.integrations.searchEligibleSchools(context.url.searchParams.get("search") ?? "", context.principal),
    },
    { method: "POST", path: /^admin\/integrations$/, permission: "integrations.manage", handle: async (context) => services.integrations.provision(await context.jsonBody(), context.principal, requestMetadata(context.request)) },
    {
      method: "POST", path: /^admin\/integrations\/([^/]+)\/approve$/, permission: "integrations.manage",
      handle: (context, match) => services.integrations.approve(uuid(match[1]!), context.principal, requestMetadata(context.request)),
    },
    {
      method: "POST", path: /^admin\/integrations\/([^/]+)\/rotate$/, permission: "integrations.manage",
      handle: (context, match) => services.integrations.rotate(uuid(match[1]!), context.principal, requestMetadata(context.request)),
    },
    {
      method: "POST", path: /^admin\/integrations\/([^/]+)\/revoke$/, permission: "integrations.manage",
      handle: (context, match) => services.integrations.revoke(uuid(match[1]!), context.principal, requestMetadata(context.request)),
    },
    {
      method: "POST", path: /^admin\/integrations\/([^/]+)\/webhooks$/, permission: "integrations.manage",
      handle: async (context, match) => services.integrations.registerWebhook(
        uuid(match[1]!),
        await context.jsonBody(),
        context.principal,
        requestMetadata(context.request),
      ),
    },
    {
      method: "POST", path: /^admin\/integrations\/([^/]+)\/webhooks\/([^/]+)\/verify$/, permission: "integrations.manage",
      handle: (context, match) => services.integrations.verifyWebhook(
        uuid(match[1]!),
        uuid(match[2]!),
        context.principal,
        requestMetadata(context.request),
      ),
    },

    {
      method: "POST", path: /^developer-sandbox\/validate$/, permission: "integrations.manage",
      handle: async (context) => {
        context.status = 200;
        const contentLength = Number(context.request.headers.get("content-length") ?? 0);
        if (Number.isFinite(contentLength) && contentLength > 100_000) {
          throw new BadRequestException("Sandbox payloads cannot exceed 100 KB.");
        }
        const principal = actor(context);
        const requestCount = await consumeMongoRateLimit("developer-sandbox:validate:" + principal.userId, 60, 60);
        if (requestCount > 60) throw new HttpException("Sandbox validation rate limit exceeded.", 429, "Too Many Requests");
        const parsed = DeveloperSandboxValidationSchema.safeParse(await context.jsonBody(100_000));
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        const schemas: Record<z.infer<typeof DeveloperSandboxEndpointSchema>, z.ZodType> = {
          "school-profile": SchoolProfileIngestionSchema,
          attendance: AttendanceIngestionSchema,
          enrollment: EnrollmentIngestionSchema,
          "staff-attendance": StaffAttendanceIngestionSchema,
          staff: StaffIngestionSchema,
          "fee-structures": FeeStructureIngestionSchema,
          "finance-transactions": FinanceTransactionIngestionSchema,
          "finance-summaries": FinanceSummaryIngestionSchema,
        };
        const validation = schemas[parsed.data.endpoint].safeParse(parsed.data.payload);
        if (validation.success) return { valid: true, endpoint: parsed.data.endpoint, issues: [] };
        return {
          valid: false,
          endpoint: parsed.data.endpoint,
          issues: validation.error.issues.slice(0, 100).map((issue) => ({
            path: issue.path.map((part) => String(part)).join("."),
            message: issue.message,
          })),
        };
      },
    },

    { method: "GET", path: /^admin\/attendance\/students$/, permission: "attendance.read", handle: (context) => services.attendance.listStudentAttendance(queryList(context), actor(context)) },
    { method: "GET", path: /^admin\/attendance\/staff$/, permission: "attendance.read", handle: (context) => services.attendance.listStaffAttendance(queryList(context), actor(context)) },
    {
      method: "POST", path: /^ingestion\/attendance$/, public: true, machineScope: "attendance.write", publishOutbox: true,
      handle: async (context) => {
        const parsed = AttendanceIngestionSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        if (!context.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
        return services.attendance.ingestStudentAttendance(parsed.data, context.machinePrincipal);
      },
    },
    {
      method: "POST", path: /^ingestion\/school-profile$/, public: true, machineScope: "school.profile.write", publishOutbox: true,
      handle: async (context) => {
        const parsed = SchoolProfileIngestionSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        if (!context.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
        return services.schools.ingestSchoolProfile(parsed.data, context.machinePrincipal);
      },
    },
    {
      method: "POST", path: /^ingestion\/staff-attendance$/, public: true, machineScope: "staff.write", publishOutbox: true,
      handle: async (context) => {
        const parsed = StaffAttendanceIngestionSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        if (!context.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
        return services.attendance.ingestStaffAttendance(parsed.data, context.machinePrincipal);
      },
    },

    {
      method: "GET", path: /^admin\/enrollment\/snapshots$/, permission: "enrollment.read",
      handle: (context) => services.enrollment.listSnapshots(queryList(context), actor(context)),
    },
    {
      method: "GET", path: /^admin\/enrollment\/snapshots\/([^/]+)$/, permission: "enrollment.read",
      handle: (context, match) => services.enrollment.getSnapshot(uuid(match[1]!), actor(context)),
    },
    {
      method: "POST", path: /^ingestion\/enrollment$/, public: true, machineScope: "enrollment.write", publishOutbox: true,
      handle: async (context) => {
        const parsed = EnrollmentIngestionSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        if (!context.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
        return services.enrollment.ingestSnapshot(parsed.data, context.machinePrincipal);
      },
    },

    {
      method: "GET", path: /^admin\/staff\/snapshots$/, permission: "staff.read",
      handle: (context) => services.staff.listSnapshots(queryList(context), actor(context)),
    },
    { method: "GET", path: /^admin\/staff\/categories$/, permission: "staff.read", handle: () => services.staff.listCategories() },
    {
      method: "POST", path: /^ingestion\/staff$/, public: true, machineScope: "staff.write", publishOutbox: true,
      handle: async (context) => {
        const parsed = StaffIngestionSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        if (!context.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
        return services.staff.ingestSnapshot(parsed.data, context.machinePrincipal);
      },
    },

    { method: "GET", path: /^admin\/finance\/fee-structures$/, permission: "finance.summary.read", handle: (context) => services.finance.listFeeStructures(queryList(context), actor(context)) },
    { method: "GET", path: /^admin\/finance\/transactions$/, permission: "finance.transactions.read", handle: (context) => services.finance.listTransactions(queryList(context), actor(context)) },
    { method: "GET", path: /^admin\/finance\/refunds$/, permission: "finance.transactions.read", handle: (context) => services.finance.listTransactions(queryList(context), actor(context), "REFUND") },
    { method: "GET", path: /^admin\/finance\/reversals$/, permission: "finance.transactions.read", handle: (context) => services.finance.listTransactions(queryList(context), actor(context), "REVERSAL") },
    { method: "GET", path: /^admin\/finance\/summaries$/, permission: "finance.summary.read", handle: (context) => services.finance.listSummaries(queryList(context), actor(context)) },
    { method: "GET", path: /^admin\/finance\/reconciliation$/, permission: "finance.reconciliation.read", handle: (context) => services.finance.listReconciliations(queryList(context), actor(context)) },
    {
      method: "POST", path: /^ingestion\/fee-structures$/, public: true, machineScope: "finance.write", publishOutbox: true,
      handle: async (context) => {
        const parsed = FeeStructureIngestionSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        if (!context.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
        return services.finance.ingestFeeStructure(parsed.data, context.machinePrincipal);
      },
    },
    {
      method: "POST", path: /^ingestion\/finance\/transactions$/, public: true, machineScope: "finance.transactions.write", publishOutbox: true,
      handle: async (context) => {
        const parsed = FinanceTransactionIngestionSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        if (!context.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
        return services.finance.ingestTransaction(parsed.data, context.machinePrincipal);
      },
    },
    {
      method: "POST", path: /^ingestion\/finance\/summaries$/, public: true, machineScope: "finance.write", publishOutbox: true,
      handle: async (context) => {
        const parsed = FinanceSummaryIngestionSchema.safeParse(await context.jsonBody());
        if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
        if (!context.machinePrincipal) throw new BadRequestException("Verified integration context is missing.");
        return services.finance.ingestSummary(parsed.data, context.machinePrincipal);
      },
    },
  ];
}

function responseForError(error: HttpException): { body: unknown; status: number } {
  if (typeof error.response !== "string") {
    return { body: error.response, status: error.status };
  }
  const title = error.status === 400 ? "Bad Request" :
    error.status === 401 ? "Unauthorized" :
      error.status === 403 ? "Forbidden" :
        error.status === 404 ? "Not Found" :
          error.status === 409 ? "Conflict" :
            error.status === 429 ? "Too Many Requests" :
              error.status === 503 ? "Service Unavailable" : "Internal Server Error";
  return {
    body: { statusCode: error.status, message: error.response, error: title },
    status: error.status,
  };
}

async function createContext(request: Request, path: string): Promise<ApiContext> {
  const url = new URL(request.url);
  const cookies: string[] = [];
  const headers = new Headers();
  const sessionId = readCookie(request.headers.get("cookie"), "edumonitor_session");
  const session = await services.auth.resolveSession(sessionId);
  let principal: unknown;
  if (session) {
    principal = session.principal;
    const remaining = Math.max(1, Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1000));
    cookies.push(...sessionCookies({ sessionId: session.sessionId, csrfToken: session.csrfToken, expiresIn: remaining }));
  }
  let bodyPromise: Promise<unknown> | undefined;
  let formPromise: Promise<Record<string, string>> | undefined;
  return {
    request,
    url,
    path,
    session,
    principal,
    headers,
    cookies,
    status: request.method.toUpperCase() === "POST" ? 201 : 200,
    jsonBody(maxBytes?: number) {
      bodyPromise ??= (async () => {
        const contentType = request.headers.get("content-type") ?? "";
        if (!contentType.toLowerCase().includes("application/json")) return undefined;
        let text: string;
        if (maxBytes === undefined) {
          text = await request.text();
        } else {
          const reader = request.body?.getReader();
          if (!reader) return undefined;
          const chunks: Uint8Array[] = [];
          let byteLength = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            byteLength += value.byteLength;
            if (byteLength > maxBytes) {
              await reader.cancel().catch(() => undefined);
              throw new BadRequestException(`JSON request bodies cannot exceed ${maxBytes} bytes.`);
            }
            chunks.push(value);
          }
          const bytes = new Uint8Array(byteLength);
          let offset = 0;
          for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.byteLength;
          }
          text = new TextDecoder().decode(bytes);
        }
        if (!text.trim()) return undefined;
        try {
          return JSON.parse(text) as unknown;
        } catch {
          throw new BadRequestException("Unexpected end of JSON input");
        }
      })();
      return bodyPromise;
    },
    formBody() {
      formPromise ??= request.text().then((text) => {
        const body: Record<string, string> = {};
        for (const [key, value] of new URLSearchParams(text)) body[key] = value;
        return body;
      });
      return formPromise;
    },
    query() {
      const values: Record<string, string | string[]> = {};
      for (const [key, value] of url.searchParams) {
        const current = values[key];
        if (current === undefined) values[key] = value;
        else if (Array.isArray(current)) current.push(value);
        else values[key] = [current, value];
      }
      return values;
    },
  };
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const prefix = "/api/v1";
  let path = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : url.pathname;
  path = path.replace(/^\/+|\/+$/g, "");
  let context: ApiContext | undefined;
  try {
    await initializeApi();
    context = await createContext(request, path);
    const method = request.method.toUpperCase();
    const route = routes().find((candidate) => {
      if (candidate.method !== method) return false;
      try {
        return decodeURIComponent(path).match(candidate.path) !== null;
      } catch {
        throw new BadRequestException("Invalid URL path encoding.");
      }
    });
    if (!route) throw new NotFoundException("Cannot " + method + " /api/v1/" + path);
    const match = decodeURIComponent(path).match(route.path);
    if (!match) throw new NotFoundException("Cannot " + method + " /api/v1/" + path);
    await authorize(context, route);
    const body = await route.handle(context, match);
    if (route.publishOutbox) {
      after(async () => {
        try {
          await publishPendingMongoOutbox();
        } catch (error: unknown) {
          console.error("Could not publish pending MongoDB outbox events after the API response", error);
        }
      });
    }
    for (const cookieHeader of context.cookies) context.headers.append("set-cookie", cookieHeader);
    return Response.json(body, { status: context.status, headers: context.headers });
  } catch (error: unknown) {
    let body: unknown;
    let status: number;
    if (error instanceof HttpException) {
      ({ body, status } = responseForError(error));
    } else {
      console.error("Next.js API request failed", error);
      body = { statusCode: 500, message: "Internal server error", error: "Internal Server Error" };
      status = 500;
    }
    if (context) {
      for (const cookieHeader of context.cookies) context.headers.append("set-cookie", cookieHeader);
      return Response.json(body, { status, headers: context.headers });
    }
    return Response.json(body, { status });
  }
}
