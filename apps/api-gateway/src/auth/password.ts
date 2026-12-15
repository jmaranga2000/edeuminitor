import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;
const DUMMY_SALT = Buffer.from("edumonitor-local-auth-dummy-salt", "utf8");

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: MAX_MEMORY,
    }, (error, key) => error ? reject(error) : resolve(key as Buffer));
  });
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12 || password.length > 128) {
    throw new Error("Passwords must be between 12 and 128 characters.");
  }
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return ["scrypt", String(SCRYPT_N), String(SCRYPT_R), String(SCRYPT_P), salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, encoded: string | null | undefined): Promise<boolean> {
  if (password.length > 1024) {
    await derive("invalid-password-length", DUMMY_SALT);
    return false;
  }
  if (!encoded) {
    await derive(password, DUMMY_SALT);
    return false;
  }
  const parts = encoded.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt" || parts[1] !== String(SCRYPT_N) || parts[2] !== String(SCRYPT_R) || parts[3] !== String(SCRYPT_P)) {
    await derive(password, DUMMY_SALT);
    return false;
  }
  try {
    const salt = Buffer.from(parts[4] ?? "", "base64url");
    const expected = Buffer.from(parts[5] ?? "", "base64url");
    if (salt.length !== 16 || expected.length !== KEY_LENGTH) {
      await derive(password, DUMMY_SALT);
      return false;
    }
    const actual = await derive(password, salt);
    return timingSafeEqual(actual, expected);
  } catch {
    await derive(password, DUMMY_SALT);
    return false;
  }
}

export function generateTemporaryPassword(): string {
  return randomBytes(24).toString("base64url");
}
