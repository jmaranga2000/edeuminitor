import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function keyFromEnvironment(name: string): Buffer {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required.");
  const key = Buffer.from(value, "base64url");
  if (key.length !== 32) throw new Error(name + " must be a 32-byte base64url value.");
  return key;
}

export function encryptWebhookSecret(secret: string): { ciphertext: string; keyId: string } {
  const key = keyFromEnvironment("WEBHOOK_ENCRYPTION_KEY");
  const keyId = process.env.WEBHOOK_ENCRYPTION_KEY_ID?.trim();
  if (!keyId || !/^[A-Za-z0-9._-]{1,64}$/.test(keyId)) throw new Error("WEBHOOK_ENCRYPTION_KEY_ID is required.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return {
    ciphertext: ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join("."),
    keyId,
  };
}

export function decryptWebhookSecret(ciphertext: string): string {
  const [version, ivText, tagText, encryptedText, extra] = ciphertext.split(".");
  if (version !== "v1" || !ivText || !tagText || !encryptedText || extra !== undefined) throw new Error("Invalid encrypted webhook secret.");
  const decipher = createDecipheriv("aes-256-gcm", keyFromEnvironment("WEBHOOK_ENCRYPTION_KEY"), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64url")), decipher.final()]).toString("utf8");
}

export function signWebhookPayload(secret: string, timestampSeconds: number, eventId: string, body: Uint8Array): string {
  const digest = createHmac("sha256", secret).update(String(timestampSeconds) + "." + eventId + ".").update(body).digest("hex");
  return "t=" + timestampSeconds + ",v1=" + digest;
}

export function verifyWebhookPayload(
  secret: string,
  signatureHeader: string | undefined,
  eventId: string,
  body: Uint8Array,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
): boolean {
  if (!signatureHeader || !Number.isSafeInteger(toleranceSeconds) || toleranceSeconds < 1 || toleranceSeconds > 900) return false;
  const match = /^t=(\d{1,12}),v1=([a-f0-9]{64})$/.exec(signatureHeader);
  if (!match?.[1] || !match[2]) return false;
  const timestamp = Number(match[1]);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;
  const expected = Buffer.from(signWebhookPayload(secret, timestamp, eventId, body).slice(6), "hex");
  const supplied = Buffer.from(match[2], "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}


export interface WebhookReplayStore {
  set(key: string, value: string, options: { EX: number; NX: true }): Promise<string | null>;
}

export async function verifyAndConsumeWebhookEvent(
  store: WebhookReplayStore, integrationId: string, eventId: string, secret: string,
  signatureHeader: string | undefined, body: Uint8Array, nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(integrationId) || !/^[A-Za-z0-9_-]{1,128}$/.test(eventId)) return false;
  if (!verifyWebhookPayload(secret, signatureHeader, eventId, body, nowSeconds)) return false;
  const replayKey = "webhook:event:" + integrationId + ":" + createHash("sha256").update(eventId).digest("hex");
  return (await store.set(replayKey, "1", { EX: 600, NX: true })) === "OK";
}
