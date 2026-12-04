import type { NextConfig } from "next";

// a connected Upstash Redis store lets serverless hosting share data between devices;
// only the production deployment of main may use it (same rule as src/server/deploy.ts)
const live = !process.env.VERCEL || (process.env.VERCEL_ENV === "production" && (process.env.VERCEL_GIT_COMMIT_REF || "main") === "main");
const cloud = live && Object.keys(process.env).some((k) => /(UPSTASH_REDIS_REST_URL|KV_REST_API_URL)$/.test(k) && process.env[k]);

const nextConfig: NextConfig = {
  output: "standalone", // small self-contained server for Docker / the droplet
  devIndicators: false, // no developer badge on screen when showing the app
  // Vercel is serverless: without a store, deployments there run on one device only
  env: { NEXT_PUBLIC_LOCAL_ONLY: process.env.VERCEL && !cloud ? "1" : "", NEXT_PUBLIC_SYNC_POLL: cloud ? "1" : "" },
};

export default nextConfig;
