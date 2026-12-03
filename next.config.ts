import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // small self-contained server for Docker / the droplet
  devIndicators: false, // no developer badge on screen when showing the app
  // Vercel is serverless and cannot hold the shared sync data, so deployments there run on one device only
  env: { NEXT_PUBLIC_LOCAL_ONLY: process.env.VERCEL ? "1" : "" },
};

export default nextConfig;
