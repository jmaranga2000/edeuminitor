import type { NextConfig } from "next";

const localGateway = "http://localhost:4000";

const nextConfig: NextConfig = {
  async rewrites() {
    // Production serves /api/v1 through the Next.js API catch-all; local development
    // keeps the independently running Nest gateway.
    if (process.env.VERCEL) return [];
    return [
      {
        source: "/api/v1/:path*",
        destination: localGateway + "/v1/:path*",
      },
    ];
  },
};

export default nextConfig;
