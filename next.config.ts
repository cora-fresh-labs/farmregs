import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Pin the workspace root to this folder (another lockfile sits higher up on the dev Mac).
  turbopack: { root: path.resolve(".") },
  // Keeps the dev badge out of local screenshots.
  devIndicators: false,
};

export default nextConfig;
