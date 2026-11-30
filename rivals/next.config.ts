import type { NextConfig } from "next";

// Rivals is built as static files (out/) that the KOBA server serves on rivals.koba.games.
// Live data (players, servers, chat) is fetched in the browser from the KOBA API.
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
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
