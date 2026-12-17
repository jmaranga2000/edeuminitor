import { randomUUID } from "node:crypto";
import { importPKCS8, importSPKI, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { GovernmentPrincipalSchema, type GovernmentPrincipal } from "./principal.js";

export const InternalServiceAudienceSchema = z.enum([
  "school-registry",
  "geospatial",
  "integration-service",
  "attendance",
  "enrollment",
  "staff",
  "finance",
]);
export type InternalServiceAudience = z.infer<typeof InternalServiceAudienceSchema>;

const InternalPrincipalClaimsSchema = z.object({
  purpose: z.literal("internal-principal"),
  principal: GovernmentPrincipalSchema,
}).passthrough();

function pemFromEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required for service identity propagation.");
  const pem = Buffer.from(value, "base64url").toString("utf8");
  if (pem.length < 80 || !pem.includes("BEGIN") || !pem.includes("KEY")) throw new Error(name + " must be a base64url-encoded Ed25519 PEM key.");
  return pem;
}

let privateKey: ReturnType<typeof importPKCS8> | undefined;
let publicKey: ReturnType<typeof importSPKI> | undefined;

export async function signInternalPrincipal(principal: GovernmentPrincipal, audience: InternalServiceAudience): Promise<{ token: string; jti: string }> {
  privateKey ??= importPKCS8(pemFromEnvironment("INTERNAL_AUTH_PRIVATE_KEY"), "EdDSA");
  const jti = randomUUID();
  const token = await new SignJWT({ purpose: "internal-principal", principal })
    .setProtectedHeader({ alg: "EdDSA", typ: "JWT", kid: "internal-ed25519-v1" })
    .setIssuer("edumonitor-api-gateway")
    .setSubject(principal.userId)
    .setAudience(audience)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime("20s")
    .sign(await privateKey);
  return { token, jti };
}

export async function verifyInternalPrincipal(token: string, audience: InternalServiceAudience): Promise<{ principal: GovernmentPrincipal; jti: string }> {
  publicKey ??= importSPKI(pemFromEnvironment("INTERNAL_AUTH_PUBLIC_KEY"), "EdDSA");
  const verified = await jwtVerify(token, await publicKey, {
    issuer: "edumonitor-api-gateway", audience, algorithms: ["EdDSA"], clockTolerance: 2,
    requiredClaims: ["sub", "jti", "iat", "exp"],
  });
  const parsed = InternalPrincipalClaimsSchema.safeParse(verified.payload);
  if (!parsed.success || parsed.data.principal.userId !== verified.payload.sub) throw new Error("Invalid internal principal token.");
  return { principal: parsed.data.principal, jti: String(verified.payload.jti) };
}

