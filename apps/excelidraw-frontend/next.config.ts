import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Shared packages are plain TypeScript
  transpilePackages: ["@repo/common"],
};

export default nextConfig;
