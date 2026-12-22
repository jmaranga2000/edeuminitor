import { createHash } from "node:crypto";
import { consumeMongoRateLimit } from "@/shared/database";

export function publicClientKey(request: Request): string {
  const forwarded = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for") : null;
  const address = forwarded?.split(",")[0]?.trim() || "unknown";
  return createHash("sha256").update(address).digest("hex").slice(0, 32);
}

export async function enforcePublicRateLimit(request: Request, bucket: string, limit: number, windowSeconds: number): Promise<boolean> {
  const count = await consumeMongoRateLimit(`public:${bucket}:${publicClientKey(request)}`, limit, windowSeconds);
  return count <= limit;
}

export function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: { "cache-control": "no-store" } });
}

export async function readJson(request: Request): Promise<unknown | null> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(length) && length > 16_384) return null;
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return null;
  try {
    const text = await request.text();
    if (text.length > 16_384) return null;
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export function newPublicReference(prefix: "REG" | "HELP"): string {
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
  return `${prefix}-${suffix}`;
}
