import type { MetadataRoute } from "next";

const paths = ["/", "/about", "/schools/register", "/schools/integration-guide", "/developers", "/developers/api", "/help"];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://edumonitor.digidwel.com";
  return paths.map((path) => ({ url: new URL(path, base).toString(), changeFrequency: path === "/developers/api" ? "monthly" : "yearly", priority: path === "/" ? 1 : 0.7 }));
}
