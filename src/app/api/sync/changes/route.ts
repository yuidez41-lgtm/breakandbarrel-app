import { authorized } from "@/server/auth";
import { cloudChanges, cloudMode } from "@/server/cloud";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await authorized(req))) return new Response("unauthorized", { status: 401 });
  if (!cloudMode()) return new Response("not found", { status: 404 });
  const since = Number(new URL(req.url).searchParams.get("since")) || 0;
  return Response.json(await cloudChanges(since), { headers: { "cache-control": "no-store" } });
}
