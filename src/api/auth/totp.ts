import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function encodeBase32(input: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of input) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function decodeBase32(input: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const character of input.toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    const digit = BASE32_ALPHABET.indexOf(character);
    if (digit < 0) continue;
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function encryptionKey(): Buffer {
  const configured = process.env.AUTH_ENCRYPTION_KEY?.trim();
  if (!configured || !/^[a-fA-F0-9]{64}$/.test(configured)) {
    throw new Error("AUTH_ENCRYPTION_KEY must be set to a 64-character hexadecimal key before configuring MFA.");
  }
  return Buffer.from(configured, "hex");
}

export function assertTotpEncryptionKeyConfigured(): void {
  void encryptionKey();
}

export function createTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function totpProvisioningUri(secret: string, email: string): string {
  const issuer = "EduMonitor Kenya";
  const label = encodeURIComponent(issuer + ":" + email);
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return "otpauth://totp/" + label + "?" + query.toString();
}

function tokenForCounter(secret: string, counter: number): string {
  const key = decodeBase32(secret);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

export function verifyTotp(secret: string, candidate: string, now = Date.now()): boolean {
  if (!/^\d{6}$/.test(candidate)) return false;
  const counter = Math.floor(now / 30_000);
  for (const delta of [-1, 0, 1]) {
    const expected = Buffer.from(tokenForCounter(secret, counter + delta));
    const actual = Buffer.from(candidate);
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) return true;
  }
  return false;
}

export function encryptTotpSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return JSON.stringify({
    iv: iv.toString("base64url"),
    tag: cipher.getAuthTag().toString("base64url"),
    data: encrypted.toString("base64url"),
  });
}

export function decryptTotpSecret(encoded: string): string {
  const value = JSON.parse(encoded) as { iv?: unknown; tag?: unknown; data?: unknown };
  if (typeof value.iv !== "string" || typeof value.tag !== "string" || typeof value.data !== "string") {
    throw new Error("Stored MFA secret is invalid.");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(value.iv, "base64url"));
  decipher.setAuthTag(Buffer.from(value.tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(value.data, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function hashMfaSessionKey(sessionId: string): string {
  return createHash("sha256").update(sessionId).digest("hex");
}
