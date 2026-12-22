import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "EduMonitor Kenya — Ministry of Education",
    short_name: "EduMonitor",
    description: "Kenya’s national education monitoring and reporting platform.",
    lang: "en-KE",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#f4f7fb",
    theme_color: "#0b4f7f",
    categories: ["education", "government", "productivity"],
    prefer_related_applications: false,
    icons: [
      { src: "/icons/edumonitor-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/edumonitor-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/edumonitor-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/edumonitor-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
