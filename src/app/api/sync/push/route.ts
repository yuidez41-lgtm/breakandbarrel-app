import { identify } from "@/server/auth";
import { pushOps, srv } from "@/server/state";
import { cloudMode, cloudPush, cloudStaff } from "@/server/cloud";
import { allowedOps } from "@/server/permissions";
import type { Op } from "@/lib/sync";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const who = await identify(req);
  if (!who) return new Response("unauthorized", { status: 401 });
  const body = (await req.json()) as { cid: string; ops: Op[] };
  if (!Array.isArray(body.ops)) return new Response("bad request", { status: 400 });
  // what this person may not change is left out; the rest of their work is still saved
  const ops = await allowedOps(who.role, body.ops, async (id) => (cloudMode() ? cloudStaff(id) : srv().db?.staff.find((s) => s.id === id)));
  if (cloudMode()) await cloudPush(String(body.cid), ops);
  else pushOps(String(body.cid), ops);
  return Response.json({ ok: true, time: Date.now() });
}
