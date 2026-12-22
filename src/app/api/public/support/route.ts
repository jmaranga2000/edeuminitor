import { randomUUID } from "node:crypto";
import { PublicSupportRequestSchema } from "@/shared/contracts";
import { initializeMongo, PublicSupportRequestModel } from "@/shared/database";
import { enforcePublicRateLimit, jsonError, newPublicReference, readJson } from "../_shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    await initializeMongo("edumonitor-public-support");
    if (!(await enforcePublicRateLimit(request, "support", 8, 3_600))) {
      return jsonError("Too many support requests. Try again later.", 429);
    }
    const body = await readJson(request);
    if (!body) return jsonError("Submit the help form as valid JSON.", 400);
    const parsed = PublicSupportRequestSchema.safeParse(body);
    if (!parsed.success) return Response.json({ error: "Check the required fields and try again.", fields: parsed.error.flatten().fieldErrors }, { status: 400, headers: { "cache-control": "no-store" } });
    if (parsed.data.website) return jsonError("The support request could not be accepted.", 400);

    const reference = newPublicReference("HELP");
    await PublicSupportRequestModel.create({
      _id: randomUUID(),
      reference,
      name: parsed.data.name,
      email: parsed.data.email,
      topic: parsed.data.topic,
      message: parsed.data.message,
      status: "OPEN",
    });
    return Response.json({ reference, status: "OPEN", message: "Your help request has been received." }, {
      status: 201,
      headers: { "cache-control": "no-store" },
    });
  } catch (error: unknown) {
    console.error("Public support request failed", error);
    return jsonError("Help requests are temporarily unavailable. Please try again later.", 503);
  }
}
