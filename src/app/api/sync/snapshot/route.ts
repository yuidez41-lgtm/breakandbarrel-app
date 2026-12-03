import { authorized, srv } from "@/server/state";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!authorized(req)) return new Response("unauthorized", { status: 401 });
  return Response.json({ db: srv().db, time: Date.now() }, { headers: { "cache-control": "no-store" } });
}
