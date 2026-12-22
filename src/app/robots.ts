import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://edumonitor.digidwel.com";
  return {
    rules: [
      { userAgent: "*", allow: ["/", "/about", "/schools/register", "/schools/integration-guide", "/developers", "/developers/api", "/help"], disallow: ["/api/", "/login", "/national/", "/counties/", "/sub-counties/", "/schools/", "/developers/sandbox", "/administration/"] },
    ],
    sitemap: new URL("/sitemap.xml", base).toString(),
  };
}
