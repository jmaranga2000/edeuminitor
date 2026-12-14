import { SchoolIntegrationModel, SchoolModel } from "./models.js";
import type { MachineIntegrationClaims, IngestionSchoolContext } from "./ingestion.js";

function stringValue(value: unknown): string | null { return typeof value === "string" && value.length > 0 ? value : null; }

export async function resolveActiveIntegrationSchool(
  claims: MachineIntegrationClaims,
  requiredScope: string,
): Promise<IngestionSchoolContext | null> {
  if (!claims.scopes.includes(requiredScope)) return null;
  const integrationValue = await SchoolIntegrationModel.findOne({
    _id: claims.integrationId,
    clientId: claims.clientId,
    schoolId: claims.schoolId,
    systemCode: claims.systemCode,
    status: "ACTIVE",
  }).lean().exec();
  if (!integrationValue) return null;
  const integration = integrationValue as Record<string, unknown>;
  const storedScopes = Array.isArray(integration.scopes) ? integration.scopes : [];
  if (!storedScopes.includes(requiredScope)) return null;
  const schoolValue = await SchoolModel.findById(claims.schoolId).lean().exec();
  if (!schoolValue) return null;
  const school = schoolValue as Record<string, unknown>;
  const schoolId = stringValue(school._id);
  const schoolName = stringValue(school.name);
  const countyId = stringValue(school.countyId);
  const subCountyId = stringValue(school.subCountyId);
  const wardId = stringValue(school.wardId);
  if (!schoolId || !schoolName || !countyId || !subCountyId || !wardId || school.status !== "ACTIVE" || school.approvalStatus !== "APPROVED") return null;
  return { integrationId: claims.integrationId, clientId: claims.clientId, systemCode: claims.systemCode, schoolId, schoolName, schoolScope: { countyId, subCountyId, wardId } };
}
