import type { NextConfig } from "next";

// Plain settings on purpose: every API route runs at request time and caches upstream data itself
// (see src/lib/server). No build-time data fetching, so a build never depends on outside services.
const nextConfig: NextConfig = {
  devIndicators: false,
};

export default nextConfig;
