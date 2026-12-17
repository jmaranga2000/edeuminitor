import { SchoolIntegrationModel } from "./models.js";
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
  const schoolId = stringValue(integration.schoolId);
  const schoolName = stringValue(integration.schoolName);
  const schoolStatus = stringValue(integration.schoolStatus);
  const approvalStatus = stringValue(integration.approvalStatus);
  const scope = integration.schoolScope;
  if (scope === null || typeof scope !== "object") return null;
  const geographicScope = scope as Record<string, unknown>;
  const countyId = stringValue(geographicScope.countyId);
  const subCountyId = stringValue(geographicScope.subCountyId);
  const wardId = stringValue(geographicScope.wardId);
  if (!schoolId || !schoolName || !countyId || !subCountyId || !wardId || schoolStatus !== "ACTIVE" || approvalStatus !== "APPROVED") return null;
  return { integrationId: claims.integrationId, clientId: claims.clientId, systemCode: claims.systemCode, schoolId, schoolName, schoolScope: { countyId, subCountyId, wardId } };
}
