"use client";
import { FEATURES } from "@/lib/features";
import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, Users, CalendarClock, Hourglass } from "lucide-react";
import { useDB } from "@/lib/store";
import { fmtDur, fmtMins, fmtTime, playedMs, prepaidLeftMs, overtime, type TableState } from "@/lib/billing";
import { cx, useNow } from "@/components/ui";
import { PoolBall, STATE_META, tableView } from "@/components/Floor";
import PoolTable from "@/components/PoolTable";
import { Logo } from "@/components/Logo";
import { SyncBadge } from "@/components/SyncRunner";

const GLOW: Record<TableState, string> = {
  available: "border-ok/50 bg-ok/[.06]",
  playing: "border-amber/60 bg-amber/[.05]",
  prepaid: "border-amber/60 bg-amber/[.05]",
  ending: "border-ember pulse-soft bg-ember/[.07]",
  overtime: "border-danger pulse-hard bg-danger/[.07]",
  paused: "border-slate/60 bg-slate/[.05]",
  checkout: "border-gold/60 bg-gold/[.05]",
  reserved: "border-violet/60 bg-violet/[.06]",
  closed: "border-line opacity-50",
};

export default function TV() {
  const d = useDB();
  const now = useNow(1000);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const idleT = useRef<ReturnType<typeof setTimeout>>(undefined);

  // keep the screen awake and hide the cursor and controls when nobody is touching it
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const wake = async () => {
      try { lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen") ?? null; } catch {}
    };
    void wake();
    const vis = () => { if (document.visibilityState === "visible") void wake(); };
    const move = () => { setIdle(false); clearTimeout(idleT.current); idleT.current = setTimeout(() => setIdle(true), 4000); };
    const fs = () => setFull(!!document.fullscreenElement);
    document.addEventListener("visibilitychange", vis);
    document.addEventListener("fullscreenchange", fs);
    window.addEventListener("mousemove", move);
    window.addEventListener("keydown", move);
    move();
    return () => {
      document.removeEventListener("visibilitychange", vis);
      document.removeEventListener("fullscreenchange", fs);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("keydown", move);
      clearTimeout(idleT.current);
      void lock?.release();
    };
  }, []);
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

  const views = d.tables.map((t) => ({ t, ...tableView(d, t, now) }));
  const count = (...s: TableState[]) => views.filter((v) => s.includes(v.state)).length;
  const free = count("available");
  const playing = count("playing", "prepaid", "ending", "overtime", "paused", "checkout");
  const soon = views
    .filter((v) => v.s && v.s.mode === "prepaid" && v.s.status === "active" && prepaidLeftMs(v.s, now) > 0)
    .map((v) => ({ name: v.t.name, left: prepaidLeftMs(v.s!, now) }))
    .sort((a, b) => a.left - b.left)[0];
  const wait = d.reservations.filter((r) => r.status === "waitlist").sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const nowHHMM = new Date(now).toTimeString().slice(0, 5);
  const upcoming = d.reservations.filter((r) => r.status === "booked" && r.time >= nowHHMM).sort((a, b) => a.time.localeCompare(b.time)).slice(0, 3);
  const fmt12 = (h: string) => { const [hh, mm] = h.split(":").map(Number); return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`; };

  return (
    <main className={cx("flex min-h-dvh flex-col overflow-x-hidden bg-[radial-gradient(ellipse_at_top,rgba(245,165,36,.10),transparent_55%)] bg-night p-[clamp(1rem,1.6vw,2.5rem)] lg:h-dvh lg:overflow-hidden", idle && "cursor-none")}>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Logo className="h-[clamp(3rem,6vw,7rem)]" />
        <div className="flex items-center gap-[clamp(1rem,2vw,3rem)]">
          <div className="flex gap-[clamp(.5rem,1vw,1.5rem)]">
            <Pill n={free} label="Available" tone="ok" />
            <Pill n={playing} label="In play" tone="amber" />
            {FEATURES.bookings && wait.length > 0 && <Pill n={wait.length} label="Waiting" tone="violet" />}
          </div>
          <div className="text-right">
            <div className="num font-display text-[clamp(1.75rem,3.2vw,4rem)] font-black leading-none">{new Date(now).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}</div>
            <div className="mt-1 text-[clamp(.75rem,1vw,1.25rem)] text-mute">{new Date(now).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" })}</div>
          </div>
        </div>
      </header>

      <div className="mt-[clamp(.5rem,1.2vh,1.5rem)] grid min-h-0 flex-1 auto-rows-[minmax(15rem,1fr)] grid-cols-2 gap-[clamp(.5rem,.9vw,1.25rem)] md:grid-cols-3 lg:grid-cols-5 lg:auto-rows-fr">
        {views.map(({ t, s, state }) => {
          const meta = STATE_META[state];
          const left = s && s.mode === "prepaid" && s.status === "active" ? prepaidLeftMs(s, now) : 0;
          const ot = s ? overtime(s, now) : null;
          const prepaidLive = !!s && s.mode === "prepaid" && state !== "checkout" && left >= 0;
          const big = !s ? null : prepaidLive ? fmtDur(left) : ot ? "+" + fmtDur(ot.ms) : fmtDur(playedMs(s, now));
          const cap = !s ? "" : prepaidLive ? "time left" : ot ? "overtime" : state === "checkout" ? "finished" : "playing";
          const label = state === "playing" || state === "prepaid" ? "In play" : meta.label;
          const word = s ? big! : state === "available" ? "FREE" : state === "reserved" ? "Reserved" : "Closed";
          const note = s
            ? `${cap}${s.mode === "prepaid" && state !== "checkout" ? ` · ${fmtMins(s.prepaidMins)} block` : ""} · from ${fmtTime(s.startedAt)}`
            : state === "available" ? "Ready for the next game" : state === "reserved" && t.reservedFor ? fmt12(t.reservedFor.time) : "Not available";
          return (
            <section key={t.id} className={cx("relative min-h-0 min-w-0 overflow-hidden rounded-[clamp(.9rem,1.4vw,2rem)] border-2 transition-colors [container-type:size]", GLOW[state])}>
              <div className="flex h-full flex-col gap-[2cqh] p-[4cqmin]">
                <div className="flex items-center justify-between gap-[2cqw]">
                  <PoolBall n={t.number} className="h-[min(15cqw,15cqh)] w-[min(15cqw,15cqh)]" />
                  <span className={cx("inline-flex min-w-0 items-center gap-[.4em] rounded-full px-[.8em] py-[.3em] text-[length:min(6.5cqw,6cqh)] font-bold", meta.chip)}>
                    <meta.Icon className="h-[1.1em] w-[1.1em] shrink-0" strokeWidth={2.5} /><span className="truncate">{label}</span>
                  </span>
                </div>
                <div className="relative min-h-0 flex-1">
                  <PoolTable n={t.number} state={state} className="absolute inset-0 h-full w-full" />
                </div>
                <div className="text-center">
                  <div
                    className={cx("num whitespace-nowrap font-display font-black leading-none tracking-tight", state === "overtime" ? "text-danger" : state === "ending" ? "text-ember" : state === "paused" ? "text-slate" : state === "available" ? "text-ok" : state === "reserved" ? "text-violet" : "")}
                    style={{ fontSize: `min(${(word.length > 8 ? 12.5 : 14)}cqw, 17cqh)` }}
                  >
                    {word}
                  </div>
                  <div className="mt-[1cqh] truncate text-[length:min(5.8cqw,5.5cqh)] text-mute">{note}</div>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <footer className="mt-[clamp(.75rem,1.4vw,2rem)] flex flex-wrap items-stretch gap-[clamp(.6rem,1.1vw,1.5rem)] text-[clamp(.85rem,1.2vw,1.6rem)]">
        <Strip Icon={Hourglass} tone="amber" title="Next table free">
          {free > 0 ? <>{free} {free === 1 ? "table is" : "tables are"} free right now</> : soon ? <>{soon.name} in about <b className="text-ink">{Math.max(1, Math.ceil(soon.left / 60000))} min</b></> : <>Ask at the counter</>}
        </Strip>
        {FEATURES.bookings && (
        <Strip Icon={Users} tone="violet" title={`Waiting list${wait.length ? ` (${wait.length})` : ""}`}>
          {wait.length ? wait.slice(0, 5).map((w, i) => <span key={w.id} className="mr-3 inline-block"><b className="num text-ink">{i + 1}.</b> {w.name.split(" ")[0]} <span className="text-mute">({w.partySize})</span></span>) : <>Nobody waiting</>}
        </Strip>
        )}
        {FEATURES.bookings && (
        <Strip Icon={CalendarClock} tone="slate" title="Reserved next">
          {upcoming.length ? upcoming.map((r) => <span key={r.id} className="mr-3 inline-block"><b className="num text-ink">{fmt12(r.time)}</b> {r.name.split(" ")[0]}</span>) : <>No more bookings today</>}
        </Strip>
        )}
      </footer>

      <div className={cx("fixed bottom-3 right-3 z-10 flex items-center gap-2 transition-opacity duration-500", idle ? "opacity-0" : "opacity-100")}>
        <SyncBadge />
        <button onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} className="grid h-10 w-10 place-items-center rounded-full bg-surface2 text-mute hover:text-ink">{full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
      </div>
    </main>
  );
}

function Pill({ n, label, tone }: { n: number; label: string; tone: "ok" | "amber" | "violet" }) {
  const c = { ok: "text-ok border-ok/40 bg-ok/10", amber: "text-amber border-amber/40 bg-amber/10", violet: "text-violet border-violet/40 bg-violet/10" }[tone];
  return (
    <div className={cx("flex items-center gap-[.6em] rounded-2xl border px-[1em] py-[.5em] text-[clamp(.85rem,1.2vw,1.6rem)]", c)}>
      <span className="num font-display text-[1.9em] font-black leading-none">{n}</span><span className="font-semibold">{label}</span>
    </div>
  );
}

function Strip({ Icon, tone, title, children }: { Icon: React.ComponentType<{ size?: number; className?: string }>; tone: "amber" | "violet" | "slate"; title: string; children: React.ReactNode }) {
  const c = { amber: "text-amber", violet: "text-violet", slate: "text-slate" }[tone];
  return (
    <div className="min-w-[14rem] flex-1 rounded-2xl border border-line bg-surface/80 px-[1.2em] py-[.8em]">
      <div className={cx("mb-1 flex items-center gap-2 text-[.75em] font-bold uppercase tracking-[.14em]", c)}><Icon size={16} />{title}</div>
      <div className="text-mute">{children}</div>
    </div>
  );
}
