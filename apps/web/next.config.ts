import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  transpilePackages: ["@twiggy/shared"],
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      "@twiggy/shared": path.resolve(__dirname, "../../packages/shared/src/index.ts"),
    };
    return config;
  },
};

export default nextConfig;
