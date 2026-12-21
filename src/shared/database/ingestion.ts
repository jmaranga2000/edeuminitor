import { createHash, randomUUID } from "node:crypto";
import type mongoose from "mongoose";
import { EventOutboxModel, IngestionReceiptModel, SchoolIntegrationModel, SyncLogModel } from "./models";
import { buildIngestionOutboxEvent } from "./ingestion-events";
import { withMongoTransaction } from "./mongo";

export type IngestionSchoolContext = {
  integrationId: string;
  clientId: string;
  systemCode: string;
  schoolId: string;
  schoolName: string;
  schoolScope: { countyId: string; subCountyId: string; wardId: string };
};

export type MachineIntegrationClaims = {
  integrationId: string;
  clientId: string;
  schoolId: string;
  systemCode: string;
  scopes: string[];
};

export class IdempotencyConflictError extends Error {
  constructor() { super("An idempotency key was already used with a different payload."); }
}

export class IntegrationInactiveError extends Error {
  constructor() { super("Integration is no longer active for this school and scope."); }
}

export class IngestionDuplicateKeyError extends Error {
  constructor() { super("The submitted record conflicts with an existing source record."); }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => JSON.stringify(key) + ":" + stableJson(child)).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

export function checksumIngestionPayload(value: unknown): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

export type IngestionReceiptResult = { receiptId: string; resourceType: string; resourceId: string; duplicate: boolean };

export async function withIngestionReceipt(
  claims: MachineIntegrationClaims,
  requiredScope: string,
  operation: string,
  idempotencyKey: string,
  payload: unknown,
  work: (session: mongoose.ClientSession) => Promise<{ resourceType: string; resourceId: string }>,
  options: { allowPendingSchoolProfile?: boolean } = {},
): Promise<IngestionReceiptResult> {
  const payloadChecksum = checksumIngestionPayload(payload);
  const filter = { integrationId: claims.integrationId, operation, idempotencyKey };
  const existingResult = async (): Promise<IngestionReceiptResult | null> => {
    const existing = await IngestionReceiptModel.findOne(filter).lean().exec();
    if (!existing) return null;
    const row = existing as Record<string, unknown>;
    if (row.payloadChecksum !== payloadChecksum) throw new IdempotencyConflictError();
    return {
      receiptId: String(row._id), resourceType: String(row.resourceType),
      resourceId: String(row.resourceId), duplicate: true,
    };
  };
  const previous = await existingResult();
  if (previous) return previous;

  try {
    return await withMongoTransaction(async (session) => {
      const duplicate = await IngestionReceiptModel.findOne(filter).session(session).lean().exec();
      const mayBootstrapSchoolProfile = options.allowPendingSchoolProfile === true && requiredScope === "school.profile.write";
      const activeIntegration = await SchoolIntegrationModel.findOne({
        _id: claims.integrationId, clientId: claims.clientId, schoolId: claims.schoolId, systemCode: claims.systemCode,
        scopes: requiredScope,
        ...(mayBootstrapSchoolProfile ? {
          $or: [
            { status: "ACTIVE", schoolStatus: "ACTIVE", approvalStatus: "APPROVED" },
            {
              status: "PENDING_APPROVAL", schoolStatus: "PENDING_VERIFICATION",
              approvalStatus: { $in: ["DRAFT", "REJECTED"] }, systemCode: "EDUCBE",
            },
          ],
        } : { status: "ACTIVE", schoolStatus: "ACTIVE", approvalStatus: "APPROVED" }),
      }).session(session).lean().exec();
      if (!activeIntegration) throw new IntegrationInactiveError();
      if (duplicate) {
        const row = duplicate as Record<string, unknown>;
        if (row.payloadChecksum !== payloadChecksum) throw new IdempotencyConflictError();
        return { receiptId: String(row._id), resourceType: String(row.resourceType), resourceId: String(row.resourceId), duplicate: true };
      }
      const resource = await work(session);
      const receiptId = randomUUID();
      const completedAt = new Date();
      const outboxEvent = buildIngestionOutboxEvent(claims, operation, idempotencyKey, payload, resource);
      await IngestionReceiptModel.create([{
        _id: receiptId, ...filter, schoolId: claims.schoolId, payloadChecksum, ...resource,
      }], { session });
      await EventOutboxModel.create([outboxEvent], { session });
      await SyncLogModel.create([{
        _id: randomUUID(), integrationId: claims.integrationId, direction: "INBOUND", operation,
        status: "SUCCEEDED", startedAt: completedAt, completedAt, recordsReceived: 1, recordsAccepted: 1, recordsRejected: 0,
        correlationId: idempotencyKey,
      }], { session });
      const healthUpdate = await SchoolIntegrationModel.updateOne({
        _id: claims.integrationId,
        clientId: claims.clientId,
        schoolId: claims.schoolId,
        systemCode: claims.systemCode,
        ...(mayBootstrapSchoolProfile ? {
          $or: [
            { status: "ACTIVE", schoolStatus: "ACTIVE", approvalStatus: "APPROVED" },
            {
              status: "PENDING_APPROVAL", schoolStatus: "PENDING_VERIFICATION",
              approvalStatus: { $in: ["DRAFT", "REJECTED"] }, systemCode: "EDUCBE",
            },
          ],
        } : { status: "ACTIVE", schoolStatus: "ACTIVE", approvalStatus: "APPROVED" }),
      }, { $set: {
        lastHealthCheckedAt: completedAt, healthStatus: "HEALTHY", healthErrorSummary: null,
      } }, { session }).exec();
      if (healthUpdate.matchedCount !== 1) throw new IntegrationInactiveError();
      return { receiptId, ...resource, duplicate: false };
    });
  } catch (error) {
    if (error instanceof IdempotencyConflictError || error instanceof IngestionDuplicateKeyError) throw error;
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === 11000) {
      const raced = await existingResult();
      if (raced) return raced;
      throw new IngestionDuplicateKeyError();
    }
    throw error;
  }
}
