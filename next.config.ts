import type { NextConfig } from "next";

// a connected Upstash Redis store lets serverless hosting share data between devices
const cloud = Object.keys(process.env).some((k) => /(UPSTASH_REDIS_REST_URL|KV_REST_API_URL)$/.test(k) && process.env[k]);

const nextConfig: NextConfig = {
  output: "standalone", // small self-contained server for Docker / the droplet
  devIndicators: false, // no developer badge on screen when showing the app
  // Vercel is serverless: without a store, deployments there run on one device only
  env: { NEXT_PUBLIC_LOCAL_ONLY: process.env.VERCEL && !cloud ? "1" : "", NEXT_PUBLIC_SYNC_POLL: cloud ? "1" : "" },
};

export default nextConfig;
