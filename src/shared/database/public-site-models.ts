import mongoose, { Schema, type Model } from "mongoose";

type PublicSiteRecord = Record<string, unknown>;
function model(name: string, schema: Schema): Model<PublicSiteRecord> {
  return (mongoose.models[name] as Model<PublicSiteRecord> | undefined) ?? mongoose.model<PublicSiteRecord>(name, schema);
}

const timestamps = { timestamps: true, versionKey: false } as const;

const SchoolRegistrationApplicationSchema = new Schema({
  _id: { type: String, required: true },
  reference: { type: String, required: true, unique: true },
  governmentSchoolCode: { type: String, required: true, trim: true, uppercase: true },
  schoolName: { type: String, required: true, trim: true },
  ownership: { type: String, required: true },
  levels: { type: [String], required: true },
  instructionMode: { type: String, required: true },
  countyId: { type: String, required: true },
  subCountyId: { type: String, required: true },
  wardId: { type: String, required: true },
  physicalAddress: { type: String, required: true },
  location: {
    type: { type: String, enum: ["Point"], required: true },
    coordinates: { type: [Number], required: true },
  },
  contactName: { type: String, required: true },
  contactRole: { type: String, required: true },
  contactEmail: { type: String, required: true, lowercase: true },
  contactPhone: { type: String, required: true },
  status: { type: String, enum: ["RECEIVED", "IN_REVIEW", "APPROVED", "REJECTED"], default: "RECEIVED", required: true },
}, timestamps);
SchoolRegistrationApplicationSchema.index({ governmentSchoolCode: 1, createdAt: -1 });
SchoolRegistrationApplicationSchema.index({ status: 1, createdAt: -1 });
SchoolRegistrationApplicationSchema.index({ location: "2dsphere" });
export const SchoolRegistrationApplicationModel = model("SchoolRegistrationApplication", SchoolRegistrationApplicationSchema);

const PublicSupportRequestSchema = new Schema({
  _id: { type: String, required: true },
  reference: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  email: { type: String, required: true, lowercase: true },
  topic: { type: String, enum: ["GENERAL", "REGISTRATION", "INTEGRATION", "API", "ACCESSIBILITY"], required: true },
  message: { type: String, required: true },
  status: { type: String, enum: ["OPEN", "IN_PROGRESS", "RESOLVED"], default: "OPEN", required: true },
}, timestamps);
PublicSupportRequestSchema.index({ status: 1, createdAt: 1 });
PublicSupportRequestSchema.index({ email: 1, createdAt: -1 });
export const PublicSupportRequestModel = model("PublicSupportRequest", PublicSupportRequestSchema);
