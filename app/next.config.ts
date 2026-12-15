import type { NextConfig } from "next";

const isVercelBuild = process.env.VERCEL === "1";
const configuredGateway = process.env.API_GATEWAY_URL?.trim();

if (isVercelBuild && !configuredGateway) {
  throw new Error("Set API_GATEWAY_URL in the Vercel portal project to the deployed API Gateway origin.");
}

const gateway = (configuredGateway ?? "http://localhost:4000").replace(/\/$/, "");

if (isVercelBuild) {
  let gatewayUrl: URL;
  try {
    gatewayUrl = new URL(gateway);
  } catch {
    throw new Error("API_GATEWAY_URL must be a valid absolute HTTP or HTTPS URL.");
  }
  if (gatewayUrl.protocol !== "https:" && gatewayUrl.protocol !== "http:") {
    throw new Error("API_GATEWAY_URL must use HTTP or HTTPS.");
  }
  if (["localhost", "127.0.0.1", "::1"].includes(gatewayUrl.hostname.replace(/^\[|\]$/g, "").toLowerCase())) {
    throw new Error("API_GATEWAY_URL cannot point to localhost in a Vercel deployment.");
  }
}

const nextConfig: NextConfig = {
  transpilePackages: ["@edumonitor/contracts"],
  webpack(config) {
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".ts", ".tsx", ".js"],
    };
    return config;
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: gateway + "/v1/:path*",
      },
    ];
  },
};

export default nextConfig;
