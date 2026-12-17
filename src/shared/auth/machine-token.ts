import { importSPKI, jwtVerify } from "jose";
import { z } from "zod";

const MachineClaimsSchema = z.object({
  scope: z.string().min(1).max(500),
  integration_id: z.string().uuid(),
  school_id: z.string().uuid(),
  system_code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
}).passthrough();

export type MachineIntegrationPrincipal = {
  clientId: string; integrationId: string; schoolId: string; systemCode: string; scopes: string[];
};

let publicKey: ReturnType<typeof importSPKI> | undefined;

function keyPem(): string {
  const value = process.env.M2M_TOKEN_PUBLIC_KEY;
  if (!value) throw new Error("M2M_TOKEN_PUBLIC_KEY is required to verify integration access tokens.");
  const pem = Buffer.from(value, "base64url").toString("utf8");
  if (pem.length < 80 || !pem.includes("BEGIN") || !pem.includes("KEY")) throw new Error("M2M_TOKEN_PUBLIC_KEY must be a base64url-encoded Ed25519 PEM key.");
  return pem;
}

export async function verifyMachineAccessToken(token: string, requiredScope?: string): Promise<MachineIntegrationPrincipal> {
  publicKey ??= importSPKI(keyPem(), "EdDSA");
  const issuer = process.env.M2M_TOKEN_ISSUER?.trim() || "edumonitor-integration-service";
  const verified = await jwtVerify(token, await publicKey, {
    issuer, audience: "edumonitor-api", algorithms: ["EdDSA"], clockTolerance: 2,
    maxTokenAge: "15 minutes", requiredClaims: ["sub", "iat", "exp"],
  });
  const parsed = MachineClaimsSchema.safeParse(verified.payload);
  if (!parsed.success || typeof verified.payload.sub !== "string") throw new Error("Invalid integration access token.");
  const scopes = parsed.data.scope.split(/\s+/).filter(Boolean);
  if (requiredScope && !scopes.includes(requiredScope)) throw new Error("Integration token does not grant the required scope.");
  return {
    clientId: verified.payload.sub, integrationId: parsed.data.integration_id,
    schoolId: parsed.data.school_id, systemCode: parsed.data.system_code, scopes,
  };
}

