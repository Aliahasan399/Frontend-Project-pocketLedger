import type { NextConfig } from "next";

/**
 * PocketLedger runs in two build modes:
 *
 * - Default (local dev, `npm run build`, Playwright): the regular Next.js
 *   production output with root-relative URLs, unchanged from earlier releases.
 * - GitHub Pages (`GITHUB_PAGES=true npm run build`): a fully static export in
 *   `out/` served from the project-site sub-path. `basePath` makes `next/link`,
 *   the App Router, and Next's own `_next` assets resolve under that sub-path.
 */
const isGithubPagesBuild = process.env.GITHUB_PAGES === "true";
const GITHUB_PAGES_BASE_PATH = "/Frontend-Project-pocketLedger";

const nextConfig: NextConfig = {
  ...(isGithubPagesBuild
    ? {
        output: "export" as const,
        basePath: GITHUB_PAGES_BASE_PATH,
        trailingSlash: true,
        // GitHub Pages cannot run the Next.js image optimizer. No route uses
        // next/image today, but this keeps the export safe if one is added.
        images: { unoptimized: true },
      }
    : {}),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
