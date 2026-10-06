import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fully static site: no server runtime, deployable to any static host.
  output: "export",
  trailingSlash: true,
  images: {
    // Required by `output: "export"` — no Next image server exists.
    unoptimized: true,
  },
};

export default nextConfig;
