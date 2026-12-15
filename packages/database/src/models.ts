import { randomUUID } from "node:crypto";
import mongoose, { Schema, type Model } from "mongoose";

const uuid = () => randomUUID();
const timestamps = { timestamps: true, versionKey: false } as const;

type MongoDocument = Record<string, unknown>;

function model(name: string, schema: Schema): Model<MongoDocument> {
  return (mongoose.models[name] as Model<MongoDocument> | undefined) ?? mongoose.model<MongoDocument>(name, schema);
}

const GeographySchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  code: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  parentId: { type: String, default: null },
  ancestors: { type: [String], default: [] },
  geometry: { type: Schema.Types.Mixed, default: null },
  sourceName: String,
  sourceVersion: String,
  importedAt: Date,
  isActive: { type: Boolean, default: true },
}, timestamps);
GeographySchema.index({ ancestors: 1, isActive: 1 });
GeographySchema.index({ geometry: "2dsphere" });
const CountySchema = GeographySchema.clone();
const SubCountySchema = GeographySchema.clone();
const WardSchema = GeographySchema.clone();
CountySchema.index({ code: 1 }, { unique: true });
SubCountySchema.index({ parentId: 1, code: 1 }, { unique: true, partialFilterExpression: { parentId: { $type: "string" } } });
WardSchema.index({ parentId: 1, code: 1 }, { unique: true, partialFilterExpression: { parentId: { $type: "string" } } });
export const CountyModel = model("County", CountySchema);
export const SubCountyModel = model("SubCounty", SubCountySchema);
export const WardModel = model("Ward", WardSchema);

const GeographyImportSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  sourceName: { type: String, required: true },
  sourceVersion: { type: String, required: true },
  licence: { type: String, required: true },
  approvalReference: { type: String, required: true },
  datasetChecksum: { type: String, required: true },
  countyCount: { type: Number, min: 0, required: true },
  subCountyCount: { type: Number, min: 0, required: true },
  wardCount: { type: Number, min: 0, required: true },
  importedBy: { type: String, required: true },
  importedAt: { type: Date, default: Date.now },
}, timestamps);
GeographyImportSchema.index({ sourceName: 1, sourceVersion: 1, datasetChecksum: 1 }, { unique: true });
export const GeographyImportModel = model("GeographyImport", GeographyImportSchema);

const SchoolSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  officialCode: { type: String, default: null },
  name: { type: String, required: true, trim: true },
  ownership: { type: String, required: true },
  level: { type: String, required: true },
  levels: { type: [String], required: true },
  status: { type: String, default: "PENDING_VERIFICATION" },
  approvalStatus: { type: String, default: "DRAFT" },
  submittedAt: { type: Date, default: null },
  reviewedAt: { type: Date, default: null },
  reviewedBy: { type: String, default: null },
  approvedAt: { type: Date, default: null },
  approvedBy: { type: String, default: null },
  categoryId: { type: String, default: null },
  countyId: { type: String, required: true },
  subCountyId: { type: String, required: true },
  wardId: { type: String, required: true },
  location: {
    type: { type: String, enum: ["Point"] },
    coordinates: { type: [Number], validate: (value: number[]) => value.length === 2 },
  },
  physicalAddress: { type: String, default: null },
  locality: { type: String, default: null },
  instructionMode: { type: String, required: true },
  registeredAt: { type: Date, default: Date.now },
  integrationSnapshot: {
    status: { type: String, default: "NOT_CONNECTED" },
    lastSuccessfulSyncAt: { type: Date, default: null },
  },
  identifiers: [{
    issuer: { type: String, required: true },
    identifierType: { type: String, required: true },
    identifierValue: { type: String, required: true },
    normalizedValue: { type: String, required: true },
  }],
}, timestamps);
SchoolSchema.index({ officialCode: 1 }, { unique: true, partialFilterExpression: { officialCode: { $type: "string" } } });
SchoolSchema.index({ countyId: 1, subCountyId: 1, wardId: 1, approvalStatus: 1, status: 1, createdAt: -1 });
SchoolSchema.index({ name: "text", officialCode: "text" });
SchoolSchema.index({ location: "2dsphere" });
SchoolSchema.index({ "identifiers.issuer": 1, "identifiers.identifierType": 1, "identifiers.normalizedValue": 1 }, { unique: true, sparse: true });
export const SchoolModel = model("School", SchoolSchema);

const SchoolCategorySchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: null },
  isActive: { type: Boolean, default: true },
}, timestamps);
export const SchoolCategoryModel = model("SchoolCategory", SchoolCategorySchema);

const ReviewSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  action: { type: String, required: true },
  previousStatus: { type: String, required: true },
  newStatus: { type: String, required: true },
  actorUserId: { type: String, required: true },
  reason: { type: String, default: null },
}, timestamps);
ReviewSchema.index({ schoolId: 1, createdAt: -1, _id: -1 });
export const SchoolReviewModel = model("SchoolReview", ReviewSchema);

const AcademicYearSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  code: { type: String, required: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  isActive: { type: Boolean, default: true },
}, timestamps);
AcademicYearSchema.index({ schoolId: 1, code: 1 }, { unique: true });
export const AcademicYearModel = model("AcademicYear", AcademicYearSchema);

const AttendanceSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  schoolName: { type: String, required: true },
  schoolScope: {
    countyId: { type: String, required: true },
    subCountyId: { type: String, required: true },
    wardId: { type: String, required: true },
  },
  academicYearId: { type: String, required: true },
  attendanceDate: { type: Date, required: true },
  gradeCode: { type: String, required: true },
  streamCode: { type: String, default: "" },
  enrolledCount: { type: Number, min: 0, required: true },
  presentCount: { type: Number, min: 0, required: true },
  absentCount: { type: Number, min: 0, required: true },
  lateCount: { type: Number, min: 0, default: 0 },
  excusedCount: { type: Number, min: 0, default: 0 },
  unknownCount: { type: Number, min: 0, default: 0 },
  sourceSubmissionId: { type: String, default: null },
  sourceSystem: { type: String, default: null },
  integrationId: { type: String, default: null },
  idempotencyKey: { type: String, default: null },
  payloadChecksum: { type: String, default: null },
  revision: { type: Number, min: 1, default: 1 },
}, timestamps);
AttendanceSchema.index({ schoolId: 1, attendanceDate: -1, _id: -1 });
AttendanceSchema.index({ "schoolScope.countyId": 1, attendanceDate: -1 });
AttendanceSchema.index({ "schoolScope.subCountyId": 1, attendanceDate: -1 });
AttendanceSchema.index({ "schoolScope.wardId": 1, attendanceDate: -1 });
AttendanceSchema.index({ schoolId: 1, academicYearId: 1, attendanceDate: 1, gradeCode: 1, streamCode: 1 }, { unique: true });
AttendanceSchema.index({ schoolId: 1, integrationId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
export const StudentAttendanceModel = model("StudentAttendance", AttendanceSchema);

const StaffAttendanceSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  schoolName: { type: String, required: true },
  schoolScope: {
    countyId: { type: String, required: true },
    subCountyId: { type: String, required: true },
    wardId: { type: String, required: true },
  },
  attendanceDate: { type: Date, required: true },
  staffCategoryCode: { type: String, required: true },
  totalCount: { type: Number, min: 0, required: true },
  presentCount: { type: Number, min: 0, required: true },
  absentCount: { type: Number, min: 0, required: true },
  onLeaveCount: { type: Number, min: 0, default: 0 },
  unknownCount: { type: Number, min: 0, default: 0 },
  sourceSubmissionId: { type: String, default: null },
  sourceSystem: { type: String, default: null },
  integrationId: { type: String, default: null },
  idempotencyKey: { type: String, default: null },
  payloadChecksum: { type: String, default: null },
  revision: { type: Number, min: 1, default: 1 },
}, timestamps);
StaffAttendanceSchema.index({ schoolId: 1, attendanceDate: -1, _id: -1 });
StaffAttendanceSchema.index({ "schoolScope.countyId": 1, attendanceDate: -1 });
StaffAttendanceSchema.index({ "schoolScope.subCountyId": 1, attendanceDate: -1 });
StaffAttendanceSchema.index({ "schoolScope.wardId": 1, attendanceDate: -1 });
StaffAttendanceSchema.index({ schoolId: 1, attendanceDate: 1, staffCategoryCode: 1 }, { unique: true });
StaffAttendanceSchema.index({ schoolId: 1, integrationId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
export const StaffAttendanceModel = model("StaffAttendance", StaffAttendanceSchema);

const EnrollmentSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  schoolName: { type: String, required: true },
  schoolScope: {
    countyId: { type: String, required: true },
    subCountyId: { type: String, required: true },
    wardId: { type: String, required: true },
  },
  totalEnrolledCount: { type: Number, min: 0, default: null },
  academicYearId: { type: String, required: true },
  asOfDate: { type: Date, required: true },
  sourceSystem: { type: String, required: true },
  sourceSnapshotId: { type: String, required: true },
  integrationId: { type: String, default: null },
  payloadChecksum: { type: String, default: null },
  idempotencyKey: { type: String, required: true },
  status: { type: String, default: "RECEIVED" },
  processedAt: { type: Date, default: null },
  dataQualitySummary: { type: Schema.Types.Mixed, default: {} },
  grades: [{
    gradeCode: { type: String, required: true },
    streamCode: { type: String, default: "" },
    genderCode: { type: String, default: "NOT_REPORTED" },
    enrolledCount: { type: Number, default: null },
    activeCount: { type: Number, default: null },
    withdrawnCount: { type: Number, default: null },
    isSuppressed: { type: Boolean, default: false },
    suppressionReason: { type: String, default: null },
  }],
}, timestamps);
EnrollmentSchema.index({ schoolId: 1, asOfDate: -1, _id: -1 });
EnrollmentSchema.index({ "schoolScope.countyId": 1, asOfDate: -1 });
EnrollmentSchema.index({ "schoolScope.subCountyId": 1, asOfDate: -1 });
EnrollmentSchema.index({ "schoolScope.wardId": 1, asOfDate: -1 });
EnrollmentSchema.index({ schoolId: 1, sourceSystem: 1, sourceSnapshotId: 1 }, { unique: true });
EnrollmentSchema.index({ schoolId: 1, idempotencyKey: 1 }, { unique: true });
export const EnrollmentSnapshotModel = model("EnrollmentSnapshot", EnrollmentSchema);

const StaffSnapshotSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  schoolName: { type: String, required: true },
  schoolScope: {
    countyId: { type: String, required: true },
    subCountyId: { type: String, required: true },
    wardId: { type: String, required: true },
  },
  academicYearId: { type: String, required: true },
  asOfDate: { type: Date, required: true },
  sourceSystem: { type: String, required: true },
  sourceSnapshotId: { type: String, required: true },
  integrationId: { type: String, default: null },
  payloadChecksum: { type: String, default: null },
  idempotencyKey: { type: String, required: true },
  status: { type: String, default: "RECEIVED" },
  processedAt: { type: Date, default: null },
  dataQualitySummary: { type: Schema.Types.Mixed, default: {} },
  categories: [{
    categoryCode: { type: String, required: true },
    employmentStatus: { type: String, required: true },
    genderCode: { type: String, default: "NOT_REPORTED" },
    staffCount: { type: Number, default: null },
    isSuppressed: { type: Boolean, default: false },
    suppressionReason: { type: String, default: null },
  }],
}, timestamps);
StaffSnapshotSchema.index({ schoolId: 1, asOfDate: -1, _id: -1 });
StaffSnapshotSchema.index({ "schoolScope.countyId": 1, asOfDate: -1 });
StaffSnapshotSchema.index({ "schoolScope.subCountyId": 1, asOfDate: -1 });
StaffSnapshotSchema.index({ "schoolScope.wardId": 1, asOfDate: -1 });
StaffSnapshotSchema.index({ schoolId: 1, sourceSystem: 1, sourceSnapshotId: 1 }, { unique: true });
StaffSnapshotSchema.index({ schoolId: 1, idempotencyKey: 1 }, { unique: true });
export const StaffSnapshotModel = model("StaffSnapshot", StaffSnapshotSchema);

const StaffCategorySchema: Schema = new Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  description: String,
  isActive: { type: Boolean, default: true },
}, timestamps);
export const StaffCategoryModel = model("StaffCategory", StaffCategorySchema);

const FeeStructureSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  schoolName: { type: String, required: true },
  schoolScope: {
    countyId: { type: String, required: true },
    subCountyId: { type: String, required: true },
    wardId: { type: String, required: true },
  },
  academicYearId: { type: String, required: true },
  code: { type: String, required: true },
  name: { type: String, required: true },
  currency: { type: String, default: "KES" },
  status: { type: String, default: "DRAFT" },
  effectiveFrom: { type: Date, required: true },
  effectiveTo: { type: Date, default: null },
  sourceSystem: String,
  sourceRecordId: String,
  integrationId: { type: String, default: null },
  idempotencyKey: { type: String, default: null },
  payloadChecksum: { type: String, default: null },
  items: [{
    itemCode: { type: String, required: true },
    description: { type: String, required: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    gradeCode: String,
    termCode: String,
    isMandatory: { type: Boolean, default: true },
  }],
}, timestamps);
FeeStructureSchema.index({ schoolId: 1, code: 1, effectiveFrom: 1 }, { unique: true });
FeeStructureSchema.index({ schoolId: 1, sourceSystem: 1, sourceRecordId: 1 }, { unique: true, partialFilterExpression: { sourceRecordId: { $type: "string" } } });
FeeStructureSchema.index({ schoolId: 1, integrationId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
FeeStructureSchema.index({ schoolId: 1, effectiveFrom: -1, _id: -1 });
FeeStructureSchema.index({ "schoolScope.countyId": 1, effectiveFrom: -1 });
FeeStructureSchema.index({ "schoolScope.subCountyId": 1, effectiveFrom: -1 });
FeeStructureSchema.index({ "schoolScope.wardId": 1, effectiveFrom: -1 });
export const FeeStructureModel = model("FeeStructure", FeeStructureSchema);

const FeeTransactionSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  schoolName: { type: String, required: true },
  schoolScope: {
    countyId: { type: String, required: true },
    subCountyId: { type: String, required: true },
    wardId: { type: String, required: true },
  },
  academicYearId: { type: String, required: true },
  feeStructureId: { type: String, default: null },
  feeStructureSourceRecordId: { type: String, default: null },
  integrationId: { type: String, default: null },
  payloadChecksum: { type: String, default: null },
  sourceSystem: { type: String, required: true },
  externalTransactionId: { type: String, required: true },
  idempotencyKey: { type: String, required: true },
  studentReferenceHash: { type: String, default: null },
  transactionType: { type: String, enum: ["PAYMENT", "REFUND", "REVERSAL", "CHARGE"], required: true },
  paymentChannel: { type: String, default: null },
  currency: { type: String, default: "KES" },
  amount: { type: mongoose.Schema.Types.Decimal128, required: true },
  status: { type: String, required: true },
  occurredAt: { type: Date, required: true },
  correlationId: { type: String, default: null },
}, timestamps);
FeeTransactionSchema.index({ schoolId: 1, sourceSystem: 1, externalTransactionId: 1 }, { unique: true });
FeeTransactionSchema.index({ schoolId: 1, idempotencyKey: 1 }, { unique: true });
FeeTransactionSchema.index({ schoolId: 1, occurredAt: -1, _id: -1 });
FeeTransactionSchema.index({ "schoolScope.countyId": 1, occurredAt: -1 });
FeeTransactionSchema.index({ "schoolScope.subCountyId": 1, occurredAt: -1 });
FeeTransactionSchema.index({ "schoolScope.wardId": 1, occurredAt: -1 });
FeeTransactionSchema.index({ schoolId: 1, transactionType: 1, occurredAt: -1 });
export const FeeTransactionModel = model("FeeTransaction", FeeTransactionSchema);

const MonitoringCorrectionSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  integrationId: { type: String, required: true },
  recordType: { type: String, enum: ["STUDENT_ATTENDANCE", "STAFF_ATTENDANCE"], required: true },
  sourceRecordId: { type: String, required: true },
  previousRevision: { type: Number, required: true },
  correctionReason: { type: String, required: true },
  snapshot: { type: Schema.Types.Mixed, required: true },
}, timestamps);
MonitoringCorrectionSchema.index({ schoolId: 1, recordType: 1, sourceRecordId: 1, previousRevision: 1 }, { unique: true });
MonitoringCorrectionSchema.index({ schoolId: 1, createdAt: -1 });
export const MonitoringCorrectionModel = model("MonitoringCorrection", MonitoringCorrectionSchema);

const FinanceSummarySchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  schoolName: { type: String, required: true },
  schoolScope: { countyId: { type: String, required: true }, subCountyId: { type: String, required: true }, wardId: { type: String, required: true } },
  integrationId: { type: String, required: true },
  sourceSystem: { type: String, required: true },
  sourceRecordId: { type: String, required: true },
  idempotencyKey: { type: String, required: true },
  payloadChecksum: { type: String, required: true },
  academicYearId: { type: String, required: true },
  periodStart: { type: Date, required: true },
  periodEnd: { type: Date, required: true },
  currency: { type: String, required: true },
  expectedAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
  confirmedCollectionsAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
  refundsAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
  reversalsAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
  outstandingAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
  reportedAt: { type: Date, required: true },
  dataStatus: { type: String, enum: ["REPORTED", "UNDER_RECONCILIATION", "VERIFIED"], default: "REPORTED" },
}, timestamps);
FinanceSummarySchema.index({ schoolId: 1, sourceSystem: 1, sourceRecordId: 1 }, { unique: true });
FinanceSummarySchema.index({ schoolId: 1, periodEnd: -1, _id: -1 });
FinanceSummarySchema.index({ "schoolScope.countyId": 1, periodEnd: -1 });
FinanceSummarySchema.index({ "schoolScope.subCountyId": 1, periodEnd: -1 });
FinanceSummarySchema.index({ "schoolScope.wardId": 1, periodEnd: -1 });
FinanceSummarySchema.index({ schoolId: 1, integrationId: 1, idempotencyKey: 1 }, { unique: true });
export const FinanceSummaryModel = model("FinanceSummary", FinanceSummarySchema);

const ReconciliationSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  schoolName: { type: String, required: true },
  schoolScope: {
    countyId: { type: String, required: true },
    subCountyId: { type: String, required: true },
    wardId: { type: String, required: true },
  },
  integrationId: { type: String, default: null },
  providerCode: { type: String, required: true },
  reconciliationDate: { type: Date, required: true },
  currency: { type: String, default: "KES" },
  statementAmount: { type: mongoose.Schema.Types.Decimal128, required: true },
  matchedAmount: { type: mongoose.Schema.Types.Decimal128, required: true },
  unmatchedAmount: { type: mongoose.Schema.Types.Decimal128, required: true },
  status: { type: String, required: true },
  idempotencyKey: { type: String, required: true },
  externalBatchReference: { type: String, default: null },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
  details: { type: Schema.Types.Mixed, default: {} },
}, timestamps);
ReconciliationSchema.index({ schoolId: 1, providerCode: 1, idempotencyKey: 1 }, { unique: true });
ReconciliationSchema.index({ schoolId: 1, reconciliationDate: -1 });
ReconciliationSchema.index({ "schoolScope.countyId": 1, reconciliationDate: -1 });
ReconciliationSchema.index({ "schoolScope.subCountyId": 1, reconciliationDate: -1 });
ReconciliationSchema.index({ "schoolScope.wardId": 1, reconciliationDate: -1 });
export const ReconciliationModel = model("Reconciliation", ReconciliationSchema);

const GovernmentUserSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  email: { type: String, default: null, lowercase: true, trim: true },
  passwordHash: { type: String, default: null, select: false },
  mustChangePassword: { type: Boolean, default: false },
  passwordChangedAt: { type: Date, default: null },
  displayName: { type: String, required: true, trim: true },
  status: { type: String, enum: ["INVITED", "ACTIVE", "SUSPENDED", "DISABLED"], default: "INVITED" },
  roleCodes: { type: [String], default: [] },
  permissions: { type: [String], default: [] },
  geographyScopes: { type: [Schema.Types.Mixed], default: [] },
  authSessionVersion: { type: Number, min: 1, default: 1 },
  mfaEnrolledAt: { type: Date, default: null },
  mfaSecretCiphertext: { type: String, default: null, select: false },
  lastAuthenticatedAt: { type: Date, default: null },
}, timestamps);
GovernmentUserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
GovernmentUserSchema.index({ roleCodes: 1, status: 1 });
export const GovernmentUserModel = model("GovernmentUser", GovernmentUserSchema);

const GovernmentRoleSchema: Schema = new Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  description: String,
  permissions: { type: [String], default: [] },
  isActive: { type: Boolean, default: true },
}, timestamps);
export const GovernmentRoleModel = model("GovernmentRole", GovernmentRoleSchema);

const SchoolIntegrationSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  schoolId: { type: String, required: true },
  schoolName: { type: String, required: true },
  schoolScope: {
    countyId: { type: String, required: true },
    subCountyId: { type: String, required: true },
    wardId: { type: String, required: true },
  },
  schoolStatus: { type: String, required: true },
  approvalStatus: { type: String, required: true },
  systemCode: { type: String, required: true },
  clientId: { type: String, required: true, unique: true },
  credentialHash: { type: String, required: true },
  credentialKeyId: { type: String, default: null },
  status: { type: String, enum: ["PENDING_APPROVAL", "ACTIVE", "SUSPENDED", "REVOKED"], default: "PENDING_APPROVAL" },
  scopes: { type: [String], default: [] },
  approvedBy: { type: String, default: null },
  approvedAt: { type: Date, default: null },
  lastAuthenticatedAt: { type: Date, default: null },
  lastHealthCheckedAt: { type: Date, default: null },
  healthStatus: { type: String, default: "UNKNOWN" },
  healthErrorSummary: { type: String, default: null },
}, timestamps);
SchoolIntegrationSchema.index({ schoolId: 1, systemCode: 1 }, { unique: true });
SchoolIntegrationSchema.index({ "schoolScope.countyId": 1, createdAt: -1 });
SchoolIntegrationSchema.index({ "schoolScope.subCountyId": 1, createdAt: -1 });
SchoolIntegrationSchema.index({ "schoolScope.wardId": 1, createdAt: -1 });
export const SchoolIntegrationModel = model("SchoolIntegration", SchoolIntegrationSchema);

const IntegrationCredentialRotationSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  integrationId: { type: String, required: true },
  previousKeyId: { type: String, default: null },
  newKeyId: { type: String, required: true },
  rotatedBy: { type: String, required: true },
  reason: { type: String, required: true },
}, timestamps);
IntegrationCredentialRotationSchema.index({ integrationId: 1, createdAt: -1 });
export const IntegrationCredentialRotationModel = model("IntegrationCredentialRotation", IntegrationCredentialRotationSchema);

const WebhookEndpointSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  integrationId: { type: String, required: true },
  endpointUrl: { type: String, required: true },
  secretFingerprint: { type: String, required: true },
  secretCiphertext: { type: String, required: true },
  secretKeyId: { type: String, required: true },
  subscribedEvents: { type: [String], default: [] },
  status: { type: String, enum: ["PENDING_VERIFICATION", "ACTIVE", "PAUSED", "REVOKED"], default: "PENDING_VERIFICATION" },
  verifiedAt: { type: Date, default: null },
  verificationTokenHash: { type: String, default: null },
  verificationExpiresAt: { type: Date, default: null },
  registeredBy: { type: String, default: null },
}, timestamps);
WebhookEndpointSchema.index({ integrationId: 1, endpointUrl: 1 }, { unique: true });
WebhookEndpointSchema.index({ integrationId: 1, status: 1 });
export const WebhookEndpointModel = model("WebhookEndpoint", WebhookEndpointSchema);

const SyncLogSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  integrationId: { type: String, required: true },
  direction: { type: String, enum: ["INBOUND", "OUTBOUND"], required: true },
  operation: { type: String, required: true },
  status: { type: String, enum: ["RUNNING", "SUCCEEDED", "PARTIAL", "FAILED", "CANCELLED"], required: true },
  startedAt: { type: Date, default: Date.now },
  completedAt: Date,
  recordsReceived: { type: Number, min: 0, default: 0 },
  recordsAccepted: { type: Number, min: 0, default: 0 },
  recordsRejected: { type: Number, min: 0, default: 0 },
  correlationId: String,
  errorCode: String,
  errorSummary: String,
}, timestamps);
SyncLogSchema.index({ integrationId: 1, startedAt: -1 });
export const SyncLogModel = model("SyncLog", SyncLogSchema);

const IngestionReceiptSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  integrationId: { type: String, required: true },
  schoolId: { type: String, required: true },
  operation: { type: String, required: true },
  idempotencyKey: { type: String, required: true },
  payloadChecksum: { type: String, required: true },
  resourceType: { type: String, required: true },
  resourceId: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
IngestionReceiptSchema.index({ integrationId: 1, operation: 1, idempotencyKey: 1 }, { unique: true });
IngestionReceiptSchema.index({ schoolId: 1, createdAt: -1 });
export const IngestionReceiptModel = model("IngestionReceipt", IngestionReceiptSchema);

const IntegrationDataQualityIssueSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  integrationId: { type: String, required: true },
  syncLogId: { type: String, default: null },
  entityType: { type: String, required: true },
  externalRecordRef: { type: String, default: null },
  issueCode: { type: String, required: true },
  severity: { type: String, enum: ["INFO", "WARNING", "ERROR", "CRITICAL"], required: true },
  details: { type: Schema.Types.Mixed, default: {} },
  status: { type: String, enum: ["OPEN", "ACKNOWLEDGED", "RESOLVED", "IGNORED"], default: "OPEN" },
  detectedAt: { type: Date, default: Date.now },
  resolvedAt: { type: Date, default: null },
}, timestamps);
IntegrationDataQualityIssueSchema.index({ integrationId: 1, detectedAt: -1 });
IntegrationDataQualityIssueSchema.index({ integrationId: 1, detectedAt: -1, status: 1 });
export const IntegrationDataQualityIssueModel = model("IntegrationDataQualityIssue", IntegrationDataQualityIssueSchema);

const WebhookDeliveryAttemptSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  webhookEndpointId: { type: String, required: true },
  eventOutboxId: { type: String, required: true },
  attemptNumber: { type: Number, min: 1, required: true },
  status: { type: String, enum: ["IN_PROGRESS", "DELIVERED", "FAILED", "RETRY_SCHEDULED", "PERMANENT_FAILURE"], required: true },
  httpStatus: { type: Number, min: 100, max: 599, default: null },
  attemptedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
  responseSummary: { type: String, default: null },
  nextAttemptAt: { type: Date, default: null },
}, timestamps);
WebhookDeliveryAttemptSchema.index({ webhookEndpointId: 1, eventOutboxId: 1, attemptNumber: 1 }, { unique: true });
WebhookDeliveryAttemptSchema.index({ webhookEndpointId: 1, attemptedAt: -1 });
WebhookDeliveryAttemptSchema.index({ nextAttemptAt: 1 }, { partialFilterExpression: { status: "RETRY_SCHEDULED" } });
export const WebhookDeliveryAttemptModel = model("WebhookDeliveryAttempt", WebhookDeliveryAttemptSchema);

const InboxSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  sourceSystem: { type: String, required: true },
  eventId: { type: String, required: true },
  eventType: { type: String, required: true },
  eventVersion: { type: Number, required: true },
  idempotencyKey: { type: String, required: true },
  correlationId: { type: String, default: null },
  occurredAt: { type: Date, required: true },
  payload: { type: Schema.Types.Mixed, required: true },
  payloadChecksum: { type: String, required: true },
  status: { type: String, default: "RECEIVED" },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: Date,
  processedAt: Date,
  errorCode: String,
  errorSummary: String,
}, timestamps);
InboxSchema.index({ sourceSystem: 1, idempotencyKey: 1 }, { unique: true });
InboxSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
export const EventInboxModel = model("EventInbox", InboxSchema);

const OutboxSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  aggregateType: { type: String, required: true },
  aggregateId: { type: String, required: true },
  eventType: { type: String, required: true },
  eventVersion: { type: Number, required: true },
  idempotencyKey: { type: String, required: true, unique: true },
  correlationId: { type: String, default: null },
  occurredAt: { type: Date, required: true },
  sourceSystem: { type: String, required: true },
  sourceIntegrationId: { type: String, default: null },
  sourceSchoolId: { type: String, default: null },
  payload: { type: Schema.Types.Mixed, required: true },
  status: { type: String, default: "PENDING" },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: Date,
  publishedAt: Date,
  lastErrorCode: String,
  lastErrorSummary: String,
}, timestamps);
OutboxSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
export const EventOutboxModel = model("EventOutbox", OutboxSchema);

const GovernmentSessionSchema: Schema = new Schema({
  _id: { type: String, required: true },
  payload: { type: Schema.Types.Mixed, required: true },
  expiresAt: { type: Date, required: true },
}, { versionKey: false });
GovernmentSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const GovernmentSessionModel = model("GovernmentSession", GovernmentSessionSchema);

const PendingMfaEnrollmentSchema: Schema = new Schema({
  _id: { type: String, required: true },
  secretCiphertext: { type: String, required: true },
  expiresAt: { type: Date, required: true },
}, { versionKey: false });
PendingMfaEnrollmentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const PendingMfaEnrollmentModel = model("PendingMfaEnrollment", PendingMfaEnrollmentSchema);

const AuthRateLimitSchema: Schema = new Schema({
  _id: { type: String, required: true },
  count: { type: Number, min: 0, required: true },
  expiresAt: { type: Date, required: true },
}, { versionKey: false });
AuthRateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AuthRateLimitModel = model("AuthRateLimit", AuthRateLimitSchema);

const InternalJtiSchema: Schema = new Schema({
  _id: { type: String, required: true },
  expiresAt: { type: Date, required: true },
}, { versionKey: false });
InternalJtiSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const InternalJtiModel = model("InternalJti", InternalJtiSchema);

const AuditSchema: Schema = new Schema({
  _id: { type: String, default: uuid },
  actorUserId: { type: String, default: null },
  actorClientId: { type: String, default: null },
  action: { type: String, required: true },
  resourceType: { type: String, required: true },
  resourceId: { type: String, default: null },
  outcome: { type: String, required: true },
  requestId: { type: String, default: null },
  correlationId: { type: String, default: null },
  sourceIp: { type: String, default: null },
  userAgent: { type: String, default: "" },
  details: { type: Schema.Types.Mixed, default: {} },
}, { ...timestamps, strict: true });
AuditSchema.index({ createdAt: -1 });
AuditSchema.index({ requestId: 1 }, { sparse: true });
AuditSchema.index({ actorUserId: 1, createdAt: -1 });
AuditSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });
export const AuditLogModel = model("AuditLog", AuditSchema);
