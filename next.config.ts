import type { NextConfig } from "next";

const configuredGateway = process.env.API_GATEWAY_URL?.trim();
const gateway = (configuredGateway ?? "http://localhost:4000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  webpack(config) {
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".ts", ".tsx", ".js"],
    };
    return config;
  },
  async rewrites() {
    // Local Next.js development proxies through to the API process. In the
    // Vercel Services deployment, root vercel.json routes /api/* directly to
    // the API service before requests reach Next.js.
    return [
      {
        source: "/api/v1/:path*",
        destination: gateway + "/v1/:path*",
      },
    ];
  },
};

export default nextConfig;
