import { authorized } from "@/server/auth";
import { srv } from "@/server/state";
import { cloudMode, cloudSnapshot } from "@/server/cloud";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await authorized(req))) return new Response("unauthorized", { status: 401 });
  const data = cloudMode() ? await cloudSnapshot() : { db: srv().db, seq: 0 };
  return Response.json({ ...data, time: Date.now() }, { headers: { "cache-control": "no-store" } });
}
