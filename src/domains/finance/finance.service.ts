import { ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Model } from "mongoose";
import {
  FeeStructureModel,
  FeeTransactionModel,
  FinanceSummaryModel,
  IdempotencyConflictError,
  IntegrationInactiveError,
  IngestionDuplicateKeyError,
  ReconciliationModel,
  checksumIngestionPayload,
  resolveActiveIntegrationSchool,
  withIngestionReceipt,
} from "../../shared/database/index.js";
import { schoolScopeFilter, type GovernmentPrincipal } from "../../shared/auth/index.js";
import type { FeeStructureIngestion, FinanceSummaryIngestion, FinanceTransactionIngestion, MonitoringListQuery } from "../../shared/contracts/index.js";
import type { MachineIntegrationClaims } from "../../shared/database/index.js";

type TransactionType = "REFUND" | "REVERSAL";

function ingestionConflict(error: unknown): never {
  if (error instanceof IntegrationInactiveError) throw new ForbiddenException(error.message);
  if (error instanceof IdempotencyConflictError || error instanceof IngestionDuplicateKeyError) throw new ConflictException(error.message);
  if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === 11000) throw new ConflictException("A source record with this identity already exists. Use a new source version and idempotency key for a correction.");
  throw error;
}

function normalizeMongoValues(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeMongoValues);
  if (value === null || typeof value !== "object" || value instanceof Date) return value;
  if (value.constructor.name === "Decimal128") return value.toString();
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, normalizeMongoValues(child)]),
  );
}

function filter(query: MonitoringListQuery, actor: GovernmentPrincipal, dateField: string) {
  const criteria: Record<string, unknown> = { ...schoolScopeFilter(actor.geographyScopes) };
  if (query.schoolId) criteria.schoolId = query.schoolId;
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = new Date(query.from + "T00:00:00.000Z");
    if (query.to) range.$lt = new Date(new Date(query.to + "T00:00:00.000Z").getTime() + 86_400_000);
    criteria[dateField] = range;
  }
  return criteria;
}

async function paginated<T>(
  model: Model<T>,
  criteria: Record<string, unknown>,
  query: MonitoringListQuery,
  dateField: string,
  excludeStudentHash = false,
) {
  const [items, total] = await Promise.all([
    model.find(criteria).sort({ [dateField]: -1, _id: -1 })
      .select(excludeStudentHash ? "-studentReferenceHash" : "")
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize).lean().exec(),
    model.countDocuments(criteria).exec(),
  ]);
  return { items: normalizeMongoValues(items), page: query.page, pageSize: query.pageSize, total };
}

@Injectable()
export class FinanceService {
  async ingestFeeStructure(input: FeeStructureIngestion, claims: MachineIntegrationClaims) {
    const school = await resolveActiveIntegrationSchool(claims, "finance.write");
    if (!school) throw new ForbiddenException("The integration is not active for an approved school or lacks finance.write scope.");
    try {
      return await withIngestionReceipt(claims, "finance.write", "finance.fee-structure.v1", input.idempotencyKey, input, async (session) => {
        const payloadChecksum = checksumIngestionPayload(input);
        const values = {
          schoolId: school.schoolId, schoolName: school.schoolName, schoolScope: school.schoolScope,
          academicYearId: input.academicYearId, code: input.code, name: input.name, currency: input.currency, status: input.status,
          effectiveFrom: new Date(input.effectiveFrom + "T00:00:00.000Z"),
          effectiveTo: input.effectiveTo ? new Date(input.effectiveTo + "T00:00:00.000Z") : null,
          sourceSystem: claims.systemCode, sourceRecordId: input.sourceRecordId, integrationId: claims.integrationId,
          idempotencyKey: input.idempotencyKey, payloadChecksum, items: input.items,
        };
        const record = await FeeStructureModel.findOne({
          schoolId: school.schoolId, sourceSystem: claims.systemCode, sourceRecordId: input.sourceRecordId,
        }).session(session).exec();
        if (record) {
          if (record.integrationId !== claims.integrationId) {
            throw new ConflictException("The source fee structure is owned by another integration.");
          }
          Object.assign(record, values);
          await record.save({ session });
        } else {
          const created = new FeeStructureModel({ _id: randomUUID(), ...values });
          await created.save({ session });
          return { resourceType: "fee_structure", resourceId: String(created._id) };
        }
        return { resourceType: "fee_structure", resourceId: String(record._id) };
      });
    } catch (error) { ingestionConflict(error); }
  }

  async ingestTransaction(input: FinanceTransactionIngestion, claims: MachineIntegrationClaims) {
    const school = await resolveActiveIntegrationSchool(claims, "finance.transactions.write");
    if (!school) throw new ForbiddenException("The integration is not active for an approved school or lacks finance.transactions.write scope.");
    try {
      return await withIngestionReceipt(claims, "finance.transactions.write", "finance.transaction.v1", input.idempotencyKey, input, async (session) => {
        const payloadChecksum = checksumIngestionPayload(input);
        const feeStructure = input.feeStructureSourceRecordId
          ? await FeeStructureModel.findOne({ schoolId: school.schoolId, sourceSystem: claims.systemCode, sourceRecordId: input.feeStructureSourceRecordId }).session(session).lean().exec()
          : null;
        if (input.feeStructureSourceRecordId && !feeStructure) throw new ConflictException("The referenced fee structure has not been synchronized.");
        const record = new FeeTransactionModel({
          _id: randomUUID(), schoolId: school.schoolId, schoolName: school.schoolName, schoolScope: school.schoolScope,
          academicYearId: input.academicYearId, feeStructureId: feeStructure ? String(feeStructure._id) : null,
          feeStructureSourceRecordId: input.feeStructureSourceRecordId ?? null, integrationId: claims.integrationId,
          sourceSystem: claims.systemCode, externalTransactionId: input.externalTransactionId, idempotencyKey: input.idempotencyKey,
          payloadChecksum, studentReferenceHash: input.studentReferenceHash ?? null, transactionType: input.transactionType,
          paymentChannel: input.paymentChannel ?? null, currency: input.currency, amount: input.amount, status: input.status,
          occurredAt: new Date(input.occurredAt), correlationId: input.correlationId ?? null,
        });
        await record.save({ session });
        return { resourceType: "finance_transaction", resourceId: String(record._id) };
      });
    } catch (error) { ingestionConflict(error); }
  }

  async ingestSummary(input: FinanceSummaryIngestion, claims: MachineIntegrationClaims) {
    const school = await resolveActiveIntegrationSchool(claims, "finance.write");
    if (!school) throw new ForbiddenException("The integration is not active for an approved school or lacks finance.write scope.");
    try {
      return await withIngestionReceipt(claims, "finance.write", "finance.summary.v1", input.idempotencyKey, input, async (session) => {
        const payloadChecksum = checksumIngestionPayload(input);
        const values = {
          schoolId: school.schoolId, schoolName: school.schoolName, schoolScope: school.schoolScope,
          integrationId: claims.integrationId, sourceSystem: claims.systemCode, sourceRecordId: input.sourceRecordId,
          idempotencyKey: input.idempotencyKey, payloadChecksum, academicYearId: input.academicYearId,
          periodStart: new Date(input.periodStart + "T00:00:00.000Z"), periodEnd: new Date(input.periodEnd + "T00:00:00.000Z"),
          currency: input.currency, expectedAmount: input.expectedAmount, confirmedCollectionsAmount: input.confirmedCollectionsAmount,
          refundsAmount: input.refundsAmount, reversalsAmount: input.reversalsAmount, outstandingAmount: input.outstandingAmount,
          reportedAt: new Date(input.reportedAt),
        };
        const record = await FinanceSummaryModel.findOne({
          schoolId: school.schoolId, sourceSystem: claims.systemCode, sourceRecordId: input.sourceRecordId,
        }).session(session).exec();
        if (record) {
          if (record.integrationId !== claims.integrationId) {
            throw new ConflictException("The source finance summary is owned by another integration.");
          }
          const materialFields = [
            "academicYearId", "periodStart", "periodEnd", "currency", "expectedAmount",
            "confirmedCollectionsAmount", "refundsAmount", "reversalsAmount", "outstandingAmount",
          ] as const;
          const materiallyChanged = materialFields.some((field) => String(record.get(field) ?? "") !== String(values[field] ?? ""));
          Object.assign(record, values);
          if (materiallyChanged) record.dataStatus = "REPORTED";
          await record.save({ session });
        } else {
          const created = new FinanceSummaryModel({ _id: randomUUID(), ...values, dataStatus: "REPORTED" });
          await created.save({ session });
          return { resourceType: "finance_summary", resourceId: String(created._id) };
        }
        return { resourceType: "finance_summary", resourceId: String(record._id) };
      });
    } catch (error) { ingestionConflict(error); }
  }

  listFeeStructures(query: MonitoringListQuery, actor: GovernmentPrincipal) {
    return paginated(
      FeeStructureModel,
      filter(query, actor, "effectiveFrom"),
      query,
      "effectiveFrom",
    );
  }

  listTransactions(query: MonitoringListQuery, actor: GovernmentPrincipal, type?: TransactionType) {
    const criteria = filter(query, actor, "occurredAt");
    if (type) criteria.transactionType = type;
    return paginated(FeeTransactionModel, criteria, query, "occurredAt", true);
  }

  listSummaries(query: MonitoringListQuery, actor: GovernmentPrincipal) {
    return paginated(FinanceSummaryModel, filter(query, actor, "periodEnd"), query, "periodEnd");
  }

  listReconciliations(query: MonitoringListQuery, actor: GovernmentPrincipal) {
    return paginated(
      ReconciliationModel,
      filter(query, actor, "reconciliationDate"),
      query,
      "reconciliationDate",
    );
  }
}
