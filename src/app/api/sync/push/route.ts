import { authorized } from "@/server/auth";
import { pushOps } from "@/server/state";
import { cloudMode, cloudPush } from "@/server/cloud";
import type { Op } from "@/lib/sync";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await authorized(req))) return new Response("unauthorized", { status: 401 });
  const body = (await req.json()) as { cid: string; ops: Op[] };
  if (!Array.isArray(body.ops)) return new Response("bad request", { status: 400 });
  if (cloudMode()) await cloudPush(String(body.cid), body.ops);
  else pushOps(String(body.cid), body.ops);
  return Response.json({ ok: true, time: Date.now() });
}
