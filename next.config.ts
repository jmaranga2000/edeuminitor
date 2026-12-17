import type { NextConfig } from "next";

const localGateway = "http://localhost:4000";

const nextConfig: NextConfig = {
  async rewrites() {
    // Vercel Services owns production /api routing. Keep the localhost proxy
    // local so a missing service route never becomes an external private-IP rewrite.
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
