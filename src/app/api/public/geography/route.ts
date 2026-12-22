import { CountyModel, SubCountyModel, WardModel, initializeMongo } from "@/shared/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type GeographyRecord = { _id?: unknown; code?: unknown; name?: unknown; parentId?: unknown };
function mapRows(rows: GeographyRecord[]) {
  return rows.map((row) => ({
    id: String(row._id ?? ""),
    code: String(row.code ?? ""),
    name: String(row.name ?? ""),
    ...(row.parentId ? { parentId: String(row.parentId) } : {}),
  }));
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const level = url.searchParams.get("level");
  const parentId = url.searchParams.get("parentId");
  if (level !== "counties" && level !== "sub-counties" && level !== "wards") {
    return Response.json({ error: "Choose counties, sub-counties, or wards." }, { status: 400 });
  }
  if (level !== "counties" && (!parentId || !/^[0-9a-f-]{36}$/i.test(parentId))) {
    return Response.json({ error: "A valid parent geography ID is required." }, { status: 400 });
  }
  try {
    await initializeMongo("edumonitor-public-geography");
    const query = level === "counties" ? { isActive: true } : { isActive: true, parentId };
    const model = level === "counties" ? CountyModel : level === "sub-counties" ? SubCountyModel : WardModel;
    const rows = await model.find(query).select({ _id: 1, code: 1, name: 1, parentId: 1 }).sort({ name: 1 }).lean().exec() as GeographyRecord[];
    return Response.json({ items: mapRows(rows) }, {
      headers: { "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (error: unknown) {
    console.error("Public geography lookup failed", error);
    return Response.json({ error: "The geography list is temporarily unavailable." }, { status: 503 });
  }
}
