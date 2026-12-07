import { guestCall, guestOrder, guestView, validPhone } from "@/server/guest";

export const dynamic = "force-dynamic";

const noStore = { "cache-control": "no-store" };

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const phone = q.get("p");
  if (!validPhone(phone)) return new Response("bad request", { status: 400 });
  const view = await guestView(Number(q.get("table")), phone, q.get("menu") === "1");
  return view ? Response.json(view, { headers: noStore }) : new Response("not available", { status: 404 });
}

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > 8000) return new Response("too large", { status: 413 });
  let body: { table?: unknown; phone?: unknown; lines?: unknown; call?: unknown };
  try { body = JSON.parse(text); } catch { return new Response("bad request", { status: 400 }); }
  if (!body || !validPhone(body.phone)) return new Response("bad request", { status: 400 });
  const table = Number(body.table);
  const result = body.call === "waiter" || body.call === "bill" || body.call === "setter"
    ? await guestCall(table, body.call)
    : await guestOrder(table, body.phone, body.lines);
  return result.ok ? Response.json({ ok: true }) : Response.json({ error: result.error }, { status: result.status });
}
