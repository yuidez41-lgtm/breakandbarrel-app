import { humanSiteKey } from "@/server/human";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ siteKey: humanSiteKey() }, { headers: { "cache-control": "no-store" } });
}
