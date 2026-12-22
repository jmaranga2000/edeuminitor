import { randomUUID } from "node:crypto";
import { PublicSchoolRegistrationSchema } from "@/shared/contracts";
import { CountyModel, initializeMongo, SchoolModel, SchoolRegistrationApplicationModel, SubCountyModel, WardModel } from "@/shared/database";
import { enforcePublicRateLimit, jsonError, newPublicReference, readJson } from "../_shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    await initializeMongo("edumonitor-public-registration");
    if (!(await enforcePublicRateLimit(request, "school-registration", 5, 86_400))) {
      return jsonError("Too many registration requests. Try again later.", 429);
    }
    const body = await readJson(request);
    if (!body) return jsonError("Submit the registration form as valid JSON.", 400);
    const parsed = PublicSchoolRegistrationSchema.safeParse(body);
    if (!parsed.success) return Response.json({ error: "Check the required fields and try again.", fields: parsed.error.flatten().fieldErrors }, { status: 400, headers: { "cache-control": "no-store" } });
    if (parsed.data.website) return jsonError("The registration could not be accepted.", 400);

    const schoolCode = parsed.data.governmentSchoolCode.toUpperCase();
    const [registeredSchool, existingRequest] = await Promise.all([
      SchoolModel.findOne({ officialCode: schoolCode }).select({ _id: 1 }).lean().exec(),
      SchoolRegistrationApplicationModel.findOne({ governmentSchoolCode: schoolCode, status: { $in: ["RECEIVED", "IN_REVIEW"] } }).select({ _id: 1 }).lean().exec(),
    ]);
    if (registeredSchool || existingRequest) {
      return jsonError("A school record or open registration request already uses that government school code. Contact the help centre if the existing record needs attention.", 409);
    }

    const [county, subCounty, ward] = await Promise.all([
      CountyModel.findOne({ _id: parsed.data.countyId, isActive: true }).select({ _id: 1 }).lean().exec(),
      SubCountyModel.findOne({ _id: parsed.data.subCountyId, parentId: parsed.data.countyId, isActive: true }).select({ _id: 1 }).lean().exec(),
      WardModel.findOne({
        _id: parsed.data.wardId,
        parentId: parsed.data.subCountyId,
        isActive: true,
        geometry: { $geoIntersects: { $geometry: { type: "Point", coordinates: [parsed.data.longitude, parsed.data.latitude] } } },
      }).select({ _id: 1 }).lean().exec(),
    ]);
    if (!county || !subCounty || !ward) {
      return jsonError("Choose an active county, constituency, and ward, and place the coordinates inside that ward.", 400);
    }

    const reference = newPublicReference("REG");
    await SchoolRegistrationApplicationModel.create({
      _id: randomUUID(), reference,
      governmentSchoolCode: schoolCode,
      schoolName: parsed.data.schoolName,
      ownership: parsed.data.ownership,
      levels: parsed.data.levels,
      instructionMode: parsed.data.instructionMode,
      countyId: parsed.data.countyId,
      subCountyId: parsed.data.subCountyId,
      wardId: parsed.data.wardId,
      physicalAddress: parsed.data.physicalAddress,
      location: { type: "Point", coordinates: [parsed.data.longitude, parsed.data.latitude] },
      contactName: parsed.data.contactName,
      contactRole: parsed.data.contactRole,
      contactEmail: parsed.data.contactEmail,
      contactPhone: parsed.data.contactPhone,
      status: "RECEIVED",
    });
    return Response.json({ reference, status: "RECEIVED", message: "Your school registration request has been received for review." }, {
      status: 201,
      headers: { "cache-control": "no-store" },
    });
  } catch (error: unknown) {
    console.error("School registration submission failed", error);
    return jsonError("Registration is temporarily unavailable. Please try again later.", 503);
  }
}
