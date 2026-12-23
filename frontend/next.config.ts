import type { NextConfig } from "next"

const API_ORIGIN = process.env.API_INTERNAL_URL || "http://127.0.0.1:8000"

const extraDevOrigins = (process.env.ALLOWED_DEV_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["three"],
  allowedDevOrigins: ["192.168.1.13", "127.0.0.1", ...extraDevOrigins],
  experimental: {
    proxyTimeout: 300_000,
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${API_ORIGIN}/api/:path*`,
      },
      {
        source: "/mcp",
        destination: `${API_ORIGIN}/mcp/`,
      },
    ]
  },
}

export default nextConfig
