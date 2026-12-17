import type { NextConfig } from "next";

const apiTarget = (process.env.API_INTERNAL_URL || "http://127.0.0.1:3001").replace(/\/$/, "");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  async rewrites() {
    return [
      {
        source: "/demo/:path*",
        destination: `${apiTarget}/demo/:path*`,
      },
    ];
  },
};

export default nextConfig;
