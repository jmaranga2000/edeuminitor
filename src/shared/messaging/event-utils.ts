import { createHash } from "node:crypto";
import type { EventEnvelope } from "../contracts/index.ts";

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Event payload numbers must be finite.");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalJson(item)).join(",") + "]";
  }
  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error("Event payloads must contain plain JSON objects.");
    }
    const record = value as Record<string, unknown>;
    const fields = Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + canonicalJson(record[key]));
    return "{" + fields.join(",") + "}";
  }
  throw new Error("Event payloads must be JSON serializable.");
}

export function eventEnvelopeChecksum(envelope: EventEnvelope): string {
  return createHash("sha256").update(canonicalJson(envelope)).digest("hex");
}

export function outboxRetryDelaySeconds(attempt: number): number {
  if (!Number.isSafeInteger(attempt) || attempt < 1) throw new RangeError("Outbox attempts must be a positive integer.");
  return Math.min(900, 2 ** attempt);
}
