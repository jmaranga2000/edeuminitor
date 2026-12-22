import {
  AcademicYearModel,
  AuditLogModel,
  CountyModel,
  EnrollmentSnapshotModel,
  FinanceSummaryModel,
  GeographyImportModel,
  IngestionReceiptModel,
  IntegrationCredentialRotationModel,
  IntegrationDataQualityIssueModel,
  EventInboxModel,
  EventOutboxModel,
  FeeStructureModel,
  FeeTransactionModel,
  GovernmentRoleModel,
  GovernmentUserModel,
  GovernmentSessionModel,
  PendingMfaEnrollmentModel,
  AuthRateLimitModel,
  ReconciliationModel,
  MonitoringCorrectionModel,
  SchoolIntegrationModel,
  SchoolModel,
  SchoolCategoryModel,
  SchoolReviewModel,
  StaffAttendanceModel,
  StaffCategoryModel,
  StaffSnapshotModel,
  StudentAttendanceModel,
  SubCountyModel,
  WardModel,
  WebhookEndpointModel,
  WebhookDeliveryAttemptModel,
  SyncLogModel,
} from "./models";
import { SchoolRegistrationApplicationModel, PublicSupportRequestModel } from "./public-site-models";

const models = [
  AcademicYearModel,
  AuditLogModel,
  CountyModel,
  EnrollmentSnapshotModel,
  FinanceSummaryModel,
  GeographyImportModel,
  IngestionReceiptModel,
  IntegrationDataQualityIssueModel,
  IntegrationCredentialRotationModel,
  MonitoringCorrectionModel,
  EventInboxModel,
  EventOutboxModel,
  FeeStructureModel,
  FeeTransactionModel,
  GovernmentRoleModel,
  GovernmentUserModel,
  GovernmentSessionModel,
  PendingMfaEnrollmentModel,
  AuthRateLimitModel,
  ReconciliationModel,
  SchoolIntegrationModel,
  SchoolModel,
  SchoolCategoryModel,
  SchoolReviewModel,
  StaffAttendanceModel,
  StaffCategoryModel,
  StaffSnapshotModel,
  StudentAttendanceModel,
  SubCountyModel,
  SyncLogModel,
  WardModel,
  WebhookEndpointModel,
  WebhookDeliveryAttemptModel,
  SchoolRegistrationApplicationModel,
  PublicSupportRequestModel,
];

export async function ensureMongoIndexes(): Promise<void> {
  const legacyIndexes = await GovernmentUserModel.collection.indexes().catch((error: unknown) => {
    const code = typeof error === "object" && error !== null && "code" in error ? (error as { code?: unknown }).code : undefined;
    if (code === 26 || code === 27) return [];
    throw error;
  });
  for (const index of legacyIndexes) {
    if (index.name && index.key && ("oidcIssuer" in index.key || "oidcSubject" in index.key)) {
      await GovernmentUserModel.collection.dropIndex(index.name);
    }
  }
  for (const model of models) await model.createIndexes();
}
