import { pair } from "@/server/auth";
import { addressOf, isHuman } from "@/server/human";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { username?: unknown; password?: unknown; code?: unknown; human?: unknown } | null;
  const username = typeof body?.username === "string" ? body.username.slice(0, 40) : "";
  const password = typeof body?.password === "string" ? body.password.slice(0, 200) : "";
  if (!username.trim() || !password) return Response.json({ error: "Type your username and password." }, { status: 400 });
  const address = addressOf(req);
  if (!(await isHuman(typeof body?.human === "string" ? body.human.slice(0, 2048) : "", address)))
    return Response.json({ error: "The security check did not finish. Wait a moment and try again." }, { status: 403 });
  const code = typeof body?.code === "string" ? body.code.slice(0, 12) : "";
  const r = await pair(username, password, address, code);
  const headers = { "cache-control": "no-store" };
  return r.ok ? Response.json({ token: r.token }, { headers }) : Response.json({ error: r.error, needCode: r.needCode }, { status: r.status, headers });
}
