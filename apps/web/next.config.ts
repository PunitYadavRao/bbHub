import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "10.*.*.*", "192.168.*.*", "172.*.*.*", "*.local"],
  images: {
    unoptimized: true,
  },
  transpilePackages: [
    "@bbhub/ui",
    "@bbhub/contracts",
    "@bbhub/config",
    "@bbhub/media",
    "@bbhub/modules",
  ],
  async rewrites() {
    return [
      {
        source: "/@:handle",
        destination: "/u/:handle",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
