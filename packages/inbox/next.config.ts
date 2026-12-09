import type { NextConfig } from "next";

const config: NextConfig = {
  // Each `next dev` in this package needs its own: one holds a lock on it,
  // and the e2e suite runs its own servers here beside `sst dev`'s.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // The shared packages are TypeScript source, as for the other Apps.
  transpilePackages: [
    "@poc/auth",
    "@poc/chrome",
    "@poc/fga",
    "@poc/frame",
    "@poc/notifications",
    "@poc/ui",
  ],
  // Keeps `next dev` from writing an AGENTS.md here: the Inbox's README.md
  // and the repo's AGENTS.md cover it.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Hides the Next.js devtools button `next dev` puts in the corner.
  devIndicators: false,
};

export default config;
