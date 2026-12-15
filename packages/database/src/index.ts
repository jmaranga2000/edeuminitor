export { createDatabasePool, type DatabasePoolOptions } from "./pool.js";
export { connectMongo, closeMongo, withMongoTransaction, serializeMongoValue } from "./mongo.js";
export {
  CountyModel,
  SubCountyModel,
  WardModel,
  SchoolModel,
  SchoolReviewModel,
  AcademicYearModel,
  StudentAttendanceModel,
  StaffAttendanceModel,
  MonitoringCorrectionModel,
  EnrollmentSnapshotModel,
  StaffSnapshotModel,
  StaffCategoryModel,
  FeeStructureModel,
  FeeTransactionModel,
  FinanceSummaryModel,
  ReconciliationModel,
  GovernmentUserModel,
  GovernmentRoleModel,
  SchoolIntegrationModel,
  IntegrationCredentialRotationModel,
  WebhookEndpointModel,
  WebhookDeliveryAttemptModel,
  IntegrationDataQualityIssueModel,
  SyncLogModel,
  EventInboxModel,
  EventOutboxModel,
  IngestionReceiptModel,
  AuditLogModel,
} from "./models.js";
export { ensureMongoIndexes } from "./mongo-indexes.js";

export { withIngestionReceipt, checksumIngestionPayload, IdempotencyConflictError, IntegrationInactiveError, IngestionDuplicateKeyError, type IngestionReceiptResult, type IngestionSchoolContext, type MachineIntegrationClaims } from "./ingestion.js";
export { resolveActiveIntegrationSchool } from "./integration-context.js";
