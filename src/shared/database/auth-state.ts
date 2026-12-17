import { createHash } from "node:crypto";
import { AuthRateLimitModel, InternalJtiModel } from "./models.js";

function duplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error as { code?: unknown }).code === 11000;
}

export async function consumeMongoRateLimit(key: string, limit: number, windowSeconds: number): Promise<number> {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowSeconds) || windowSeconds < 1) {
    throw new Error("Rate limit configuration is invalid.");
  }
  const windowMs = windowSeconds * 1000;
  const bucket = Math.floor(Date.now() / windowMs);
  const id = createHash("sha256").update(key + ":" + bucket).digest("hex");
  const expiresAt = new Date((bucket + 1) * windowMs + 60_000);
  try {
    const row = await AuthRateLimitModel.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, new: true, lean: true },
    ).exec();
    const count = row && typeof row.count === "number" ? row.count : Number.NaN;
    if (!Number.isSafeInteger(count) || count < 1) throw new Error("Rate limit counter could not be read.");
    return count;
  } catch (error) {
    if (!duplicateKey(error)) throw error;
    const row = await AuthRateLimitModel.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 } },
      { new: true, lean: true },
    ).exec();
    const count = row && typeof row.count === "number" ? row.count : Number.NaN;
    if (!Number.isSafeInteger(count) || count < 1) throw new Error("Rate limit counter could not be read.");
    return count;
  }
}

export async function consumeMongoInternalJti(audience: string, jti: string, ttlSeconds = 30): Promise<boolean> {
  if (!audience || !jti || !Number.isSafeInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 300) return false;
  const id = createHash("sha256").update(audience + ":" + jti).digest("hex");
  try {
    await InternalJtiModel.create({ _id: id, expiresAt: new Date(Date.now() + ttlSeconds * 1000) });
    return true;
  } catch (error) {
    if (duplicateKey(error)) return false;
    throw error;
  }
}
