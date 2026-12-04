import { pair } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { username?: unknown; password?: unknown } | null;
  const username = typeof body?.username === "string" ? body.username.slice(0, 40) : "";
  const password = typeof body?.password === "string" ? body.password.slice(0, 200) : "";
  if (!username.trim() || !password) return Response.json({ error: "Type your username and password." }, { status: 400 });
  const address = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const r = await pair(username, password, address);
  const headers = { "cache-control": "no-store" };
  return r.ok ? Response.json({ token: r.token }, { headers }) : Response.json({ error: r.error }, { status: r.status, headers });
}
