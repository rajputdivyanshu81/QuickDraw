import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    redirects: async () => [{ source: "/docs", destination: "/docs/getting-started", permanent: false }],
};

export default nextConfig;
