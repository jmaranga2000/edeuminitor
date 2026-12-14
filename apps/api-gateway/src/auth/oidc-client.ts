import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";

const OidcDiscoverySchema = z.object({
  issuer: z.string().url(),
  authorization_endpoint: z.string().url(),
  token_endpoint: z.string().url(),
  jwks_uri: z.string().url(),
  end_session_endpoint: z.string().url().optional(),
}).passthrough();

export type OidcTransaction = {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
};

export type OidcIdentity = {
  issuer: string;
  subject: string;
  email: string | null;
  displayName: string;
  idToken: string;
  mfaVerified: boolean;
  authTime: number;
};

type OidcDiscovery = z.infer<typeof OidcDiscoverySchema>;

let discoveryPromise: Promise<OidcDiscovery> | undefined;
let remoteJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(name + " is required for government OIDC.");
  return value;
}

function secureEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function secureIssuer(): string {
  const issuer = requiredEnvironment("KEYCLOAK_ISSUER").replace(/\/$/, "");
  const url = new URL(issuer);
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("KEYCLOAK_ISSUER must use HTTPS in production.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("KEYCLOAK_ISSUER must be a clean issuer URL.");
  }
  return issuer;
}

async function discover(): Promise<OidcDiscovery> {
  if (!discoveryPromise) {
    const issuer = secureIssuer();
    const url = issuer + "/.well-known/openid-configuration";
    discoveryPromise = fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000) })
      .then(async (response) => {
        if (!response.ok) throw new Error("OIDC discovery request failed.");
        const metadata = OidcDiscoverySchema.parse(await response.json());
        if (metadata.issuer !== issuer) throw new Error("OIDC discovery issuer did not match configuration.");
        const issuerOrigin = new URL(issuer).origin;
        for (const endpoint of [metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri, metadata.end_session_endpoint]) {
          if (endpoint && new URL(endpoint).origin !== issuerOrigin) {
            throw new Error("OIDC discovery returned an endpoint outside the configured identity provider.");
          }
        }
        remoteJwks = createRemoteJWKSet(new URL(metadata.jwks_uri), { timeoutDuration: 5000, cooldownDuration: 30000 });
        return metadata;
      })
      .catch((error: unknown) => {
        discoveryPromise = undefined;
        throw error;
      });
  }
  return discoveryPromise;
}

export function safeReturnPath(value: string | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("\r") || value.includes("\n")) {
    return "/schools";
  }
  try {
    const url = new URL(value, "https://portal.invalid");
    if (url.origin !== "https://portal.invalid" || url.pathname.startsWith("/api/")) return "/schools";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/schools";
  }
}

function redirectUri(): string {
  const value = requiredEnvironment("OIDC_REDIRECT_URI");
  const url = new URL(value);
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") throw new Error("OIDC_REDIRECT_URI must use HTTPS in production.");
  if (url.username || url.password || url.hash) throw new Error("OIDC_REDIRECT_URI must be a clean callback URL.");
  return url.toString();
}

export async function beginOidcLogin(returnTo: string | undefined): Promise<{ url: string; transaction: OidcTransaction }> {
  const metadata = await discover();
  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  const transaction: OidcTransaction = {
    state,
    nonce,
    codeVerifier,
    returnTo: safeReturnPath(returnTo),
  };
  const url = new URL(metadata.authorization_endpoint);
  url.searchParams.set("client_id", requiredEnvironment("OIDC_CLIENT_ID"));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("scope", "openid profile email");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("max_age", "43200");
  const acrValues = process.env.OIDC_MFA_ACR_VALUES?.trim();
  if (acrValues) url.searchParams.set("acr_values", acrValues);
  return { url: url.toString(), transaction };
}

export async function exchangeOidcCode(code: string, transaction: OidcTransaction): Promise<OidcIdentity> {
  if (code.length < 8 || code.length > 4096) throw new Error("Invalid OIDC authorization code.");
  const metadata = await discover();
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: requiredEnvironment("OIDC_CLIENT_ID"),
    code,
    redirect_uri: redirectUri(),
    code_verifier: transaction.codeVerifier,
  });
  const secret = process.env.OIDC_CLIENT_SECRET;
  const headers = new Headers({ "content-type": "application/x-www-form-urlencoded", accept: "application/json" });
  if (secret) headers.set("authorization", "Basic " + Buffer.from(requiredEnvironment("OIDC_CLIENT_ID") + ":" + secret).toString("base64"));
  const response = await fetch(metadata.token_endpoint, {
    method: "POST",
    headers,
    body: form,
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("OIDC authorization code exchange failed.");
  const tokenResponse: unknown = await response.json();
  const parsed = z.object({ id_token: z.string().min(16).max(16384) }).passthrough().safeParse(tokenResponse);
  if (!parsed.success) throw new Error("OIDC provider did not return an ID token.");
  if (!remoteJwks) throw new Error("OIDC signing keys are unavailable.");
  const clientId = requiredEnvironment("OIDC_CLIENT_ID");
  const verified = await jwtVerify(parsed.data.id_token, remoteJwks, {
    issuer: secureIssuer(),
    audience: clientId,
    algorithms: ["RS256", "PS256", "ES256"],
    clockTolerance: 5,
    maxTokenAge: "10 minutes",
    requiredClaims: ["sub", "nonce", "iat", "exp", "auth_time"],
  });
  const claims = verified.payload;
  if (typeof claims.sub !== "string" || !secureEqual(String(claims.nonce ?? ""), transaction.nonce)) {
    throw new Error("OIDC identity token claims did not match the sign-in transaction.");
  }
  if (claims.azp !== undefined && claims.azp !== clientId) {
    throw new Error("OIDC identity token authorized party did not match the client.");
  }
  if (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== clientId) {
    throw new Error("OIDC identity token with multiple audiences must identify the authorized party.");
  }
  const authTime = claims.auth_time;
  if (typeof authTime !== "number" || authTime > Math.floor(Date.now() / 1000) + 30 || Math.floor(Date.now() / 1000) - authTime > 43200) {
    throw new Error("OIDC authentication time is invalid.");
  }
  const amr = Array.isArray(claims.amr) ? claims.amr.filter((item): item is string => typeof item === "string") : [];
  const acr = typeof claims.acr === "string" ? claims.acr : "";
  const acceptedAcr = new Set((process.env.OIDC_MFA_ACR_VALUES ?? "").split(/\s+/).filter(Boolean));
  const mfaVerified = amr.some((item) => ["otp", "mfa", "hwk", "swk"].includes(item.toLowerCase())) || acceptedAcr.has(acr);
  return {
    issuer: secureIssuer(),
    subject: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    displayName: typeof claims.name === "string" ? claims.name : typeof claims.preferred_username === "string" ? claims.preferred_username : "Government user",
    idToken: parsed.data.id_token,
    mfaVerified,
    authTime,
  };
}

export async function createOidcLogoutUrl(idToken: string): Promise<string | null> {
  const metadata = await discover();
  if (!metadata.end_session_endpoint) return null;
  const url = new URL(metadata.end_session_endpoint);
  url.searchParams.set("id_token_hint", idToken);
  url.searchParams.set("client_id", requiredEnvironment("OIDC_CLIENT_ID"));
  url.searchParams.set("post_logout_redirect_uri", process.env.GOVERNMENT_PORTAL_ORIGIN ?? "http://localhost:3000");
  return url.toString();
}

export function oidcIssuer(): string {
  return secureIssuer();
}
