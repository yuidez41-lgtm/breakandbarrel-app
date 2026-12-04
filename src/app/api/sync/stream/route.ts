import { authorized } from "@/server/auth";
import { srv } from "@/server/state";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await authorized(req))) return new Response("unauthorized", { status: 401 });
  const s = srv();
  const enc = new TextEncoder();
  let send: ((m: string) => void) | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    start(ctrl) {
      send = (m) => { try { ctrl.enqueue(enc.encode(`data: ${m}\n\n`)); } catch {} };
      s.subs.add(send);
      ctrl.enqueue(enc.encode(`retry: 2000\n: connected\n\n`));
      ping = setInterval(() => { try { ctrl.enqueue(enc.encode(`: ping\n\n`)); } catch {} }, 20000);
      req.signal.addEventListener("abort", () => {
        if (send) s.subs.delete(send);
        if (ping) clearInterval(ping);
        try { ctrl.close(); } catch {}
      });
    },
    cancel() {
      if (send) s.subs.delete(send);
      if (ping) clearInterval(ping);
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-store, no-transform", connection: "keep-alive", "x-accel-buffering": "no" },
  });
}
