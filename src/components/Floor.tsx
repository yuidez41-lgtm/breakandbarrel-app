"use client";
import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Ban, UtensilsCrossed, CalendarClock, Circle, Hourglass, Pause, Play, Receipt, TriangleAlert, AlarmClock, Search } from "lucide-react";
import { useDB, activeSessionFor, ordersFor, actions, computeCharges } from "@/lib/store";
import { fmtDur, fmtMins, fmtTime, peso, playedMs, sessionState, prepaidLeftMs, overtime, type TableState } from "@/lib/billing";
import { CALL_LABEL, openCalls } from "@/lib/calls";
import type { DB, TableDef } from "@/lib/types";
import { cx, useNow, beep } from "./ui";
import TableSheet from "./TableSheet";
import PoolTable from "./PoolTable";

export const STATE_META: Record<TableState, { label: string; Icon: LucideIcon; ring: string; chip: string; felt: string; rail: string }> = {
  available: { label: "Available", Icon: Circle, ring: "border-transparent", chip: "bg-black/35 text-white/80", felt: "#17402f", rail: "#4a3320" },
  playing: { label: "Open time", Icon: Play, ring: "border-amber glow", chip: "bg-amber text-night", felt: "#1f7350", rail: "#7a4b23" },
  prepaid: { label: "Prepaid", Icon: Hourglass, ring: "border-amber glow", chip: "bg-amber text-night", felt: "#1f7350", rail: "#7a4b23" },
  ending: { label: "Ending soon", Icon: AlarmClock, ring: "border-ember pulse-soft", chip: "bg-ember text-white", felt: "#8a5a1d", rail: "#8a3d12" },
  overtime: { label: "Overtime", Icon: TriangleAlert, ring: "border-danger pulse-hard", chip: "bg-white text-danger", felt: "#86282d", rail: "#6d1d21" },
  paused: { label: "Paused", Icon: Pause, ring: "border-slate", chip: "bg-slate text-night", felt: "#34404f", rail: "#414a59" },
  checkout: { label: "Ready to bill", Icon: Receipt, ring: "border-gold", chip: "bg-gold text-night", felt: "#6e6220", rail: "#7d691d" },
  reserved: { label: "Reserved", Icon: CalendarClock, ring: "border-violet", chip: "bg-violet text-white", felt: "#46377a", rail: "#4a3a7a" },
  closed: { label: "Closed", Icon: Ban, ring: "border-transparent opacity-55", chip: "bg-black/40 text-white/60", felt: "#26262a", rail: "#2f2f33" },
};

export function tableView(d: DB, t: TableDef, now: number) {
  const s = activeSessionFor(d, t.id);
  const state: TableState = s ? sessionState(s, now) : t.closed ? "closed" : t.reservedFor ? "reserved" : "available";
  return { s, state };
}

const BALL_COLORS = ["#f2c230", "#2563c9", "#d33a2c", "#6b3fa0", "#e8742a", "#1f8a4c", "#8a2430", "#101012"];

/** A numbered billiard ball: solids 1 to 8, stripes from 9 up, like a real rack. */
export function PoolBall({ n, className = "h-11 w-11" }: { n: number; className?: string }) {
  const stripe = n > 8;
  const color = BALL_COLORS[(stripe ? n - 9 : n - 1) % 8];
  return (
    <svg viewBox="0 0 44 44" className={cx("shrink-0 drop-shadow-[0_3px_3px_rgba(0,0,0,.45)]", className)} aria-label={`Table ${n}`} role="img">
      <defs><clipPath id={`ball${n}`}><circle cx="22" cy="22" r="21" /></clipPath></defs>
      <circle cx="22" cy="22" r="21" fill={stripe ? "#f4f1ea" : color} />
      {stripe && <rect x="0" y="10" width="44" height="24" fill={color} clipPath={`url(#ball${n})`} />}
      <circle cx="22" cy="22" r="11.5" fill="#f8f5ee" />
      <text x="22" y="27" textAnchor="middle" fontSize={n > 9 ? 13 : 15} fontWeight="900" fontFamily="Montserrat, Arial, sans-serif" fill="#0e0e0f">{n}</text>
      <ellipse cx="15" cy="12" rx="7" ry="4.5" fill="#fff" opacity=".28" />
    </svg>
  );
}

/** Table drawing with its number ball, used on the TV wall. */
export function MiniTable({ n, state, big }: { n: number; state: TableState; big?: boolean }) {
  return (
    <div className="relative">
      <PoolTable n={n} state={state} className={cx("w-full", big ? "h-32" : "h-28")} />
      <PoolBall n={n} className="absolute -left-1 -top-1 h-9 w-9" />
    </div>
  );
}

/** One table: the drawing shows what is happening, the lines below say how long and how much. */
export function TableCard({ d, t, now, onOpen }: { d: DB; t: TableDef; now: number; onOpen?: () => void }) {
  const { s, state } = tableView(d, t, now);
  const meta = STATE_META[state];
  // a guest can order on the tablet before the clock starts: that waits on a tab for this table
  const waiting = !s ? d.tabs.find((x) => x.tableId === t.id && x.status === "open") : undefined;
  const orders = s ? ordersFor(d, { sessionId: s.id }) : waiting ? ordersFor(d, { tabId: waiting.id }) : [];
  const live = orders.flatMap((o) => o.items.filter((i) => !i.voided));
  const orderCount = live.reduce((a, i) => a + i.qty, 0);
  const calls = openCalls([t]);
  const readyCount = live.filter((i) => i.status === "ready").reduce((a, i) => a + i.qty, 0);
  const waitingDue = waiting ? computeCharges(d, { tabId: waiting.id }, now).subtotal : 0;
  const plan = d.ratePlans.find((p) => p.id === t.ratePlanId);
  const prepaid = !!s && s.mode === "prepaid" && state !== "checkout";
  const ot = s ? overtime(s, now) : null;
  const left = s && prepaid ? prepaidLeftMs(s, now) : 0;
  const pct = s && prepaid ? Math.min(100, (playedMs(s, now) / (s.prepaidMins * 60000)) * 100) : 0;
  const total = s ? computeCharges(d, { sessionId: s.id }, now).subtotal : 0; // still to collect
  const endsAt = s && prepaid ? s.startedAt + s.prepaidMins * 60000 + s.pauses.reduce((a, p) => a + ((p.to ?? now) - p.from), 0) : 0;

  const clock = !s ? "" : prepaid && left >= 0 ? fmtDur(left) : ot ? "+" + fmtDur(ot.ms) : fmtDur(playedMs(s, now));
  const detail = !s
    ? state === "reserved" ? `${t.reservedFor?.name}, ${t.reservedFor?.time}`
      : state === "closed" ? t.closedNote || "Out of service"
      : plan ? `${peso(plan.hourlyRate).replace(".00", "")}/hr, ${fmtMins(plan.minimumMins)} minimum` : ""
    : ot ? (ot.charge > 0 ? `Overtime +${peso(ot.charge)}` : "In grace period")
    : prepaid ? `${fmtTime(s.startedAt)} to ${fmtTime(endsAt)}`
    : state === "checkout" ? "Total time played"
    : `Started ${fmtTime(s.startedAt)}`;

  return (
    <button
      onClick={onOpen}
      className={cx(
        "group relative flex lg:min-h-[15.5rem] flex-col overflow-hidden rounded-3xl border-2 bg-surface p-2.5 text-left transition duration-150 hover:-translate-y-0.5 hover:bg-surface2 active:scale-[.98]",
        state === "available" ? (waiting ? "border-amber" : "border-line") : meta.ring
      )}
    >
      {(calls.length > 0 || readyCount > 0 || live.length > 0) && (
        <span className="absolute inset-x-2 top-2 z-10 flex flex-col items-start gap-1">
          {calls.map((c) => <span key={c.kind} className={cx("rounded-full px-2.5 py-1 text-[11px] font-black", c.by ? "bg-surface2 text-ink" : "pulse-soft bg-ember text-white")}>{CALL_LABEL[c.kind]}{c.by ? `: ${c.by}` : ""}</span>)}
          {live.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-night/85 px-2.5 py-1 text-[11px] font-black text-amber"><UtensilsCrossed size={11} />{orderCount} ordered</span>}
          {readyCount > 0 && <span className="rounded-full bg-ok px-2.5 py-1 text-[11px] font-black text-night">{readyCount} ready to serve</span>}
        </span>
      )}
      <span className="relative block aspect-[240/130] w-full lg:aspect-auto lg:min-h-0 lg:flex-1">
        <PoolTable n={t.number} state={state} className="absolute inset-0 h-full w-full drop-shadow-[0_8px_10px_rgba(0,0,0,.5)] transition duration-200 group-hover:scale-[1.02]" />
      </span>

      <span className="mt-2 flex items-center gap-2">
        <PoolBall n={t.number} className="h-8 w-8" />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm font-bold">{s?.customer || t.name}</span>
          <span className={cx("num block text-[11px] line-clamp-2", ot ? "font-bold text-danger" : "text-mute")}>{detail}</span>
        </span>
        <span className={cx("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold", state === "overtime" ? "bg-danger text-white" : meta.chip)}>
          <meta.Icon size={11} strokeWidth={2.6} /><span className="max-sm:hidden lg:max-2xl:hidden">{meta.label}</span>
        </span>
      </span>

      <span className={cx("@container mt-1.5 flex min-h-9 items-center justify-between gap-1", !s && "flex-wrap")}>
        {s ? (
          <>
            <span className={cx("num whitespace-nowrap font-display text-[length:clamp(.8rem,9cqw,1.75rem)] font-black leading-none tracking-tight", state === "overtime" && "text-danger", state === "ending" && "text-ember", state === "paused" && "text-slate")}>{clock}</span>
            <span className="flex items-center gap-1.5">
              <span className="num whitespace-nowrap font-display text-[length:clamp(.7rem,6.4cqw,1.125rem)] font-black text-amber">{total === 0 && s.prepaidPaid > 0 ? <span className="text-ok">PAID</span> : peso(total).replace(".00", "")}</span>
            </span>
          </>
        ) : waiting ? (
          <>
            <span className="text-sm font-black text-amber">To pay</span>
            <span className="num font-display text-base font-black text-amber">{peso(waitingDue).replace(".00", "")}</span>
          </>
        ) : (
          <>
            <span className={cx("font-display text-[1.35rem] font-black leading-none sm:text-2xl", state === "available" ? "text-ok" : "text-mute")}>{state === "available" ? "FREE" : meta.label.toUpperCase()}</span>
            {state !== "closed" && <span className="whitespace-nowrap rounded-xl bg-amber/15 px-3 py-2 text-center text-xs font-bold text-amber transition group-hover:bg-amber group-hover:text-night max-sm:w-full">Start table</span>}
          </>
        )}
      </span>

      {prepaid && (
        <span className="absolute inset-x-0 bottom-0 block h-1 bg-night">
          <span className={cx("block h-full", ot ? "bg-danger" : state === "ending" ? "bg-ember" : "bg-amber")} style={{ width: `${pct}%` }} />
        </span>
      )}
    </button>
  );
}

/** One table as a single line, for phones: who, how long, how much. */
export function TableRow({ d, t, now, onOpen }: { d: DB; t: TableDef; now: number; onOpen: () => void }) {
  const { s, state } = tableView(d, t, now);
  const meta = STATE_META[state];
  const waiting = !s ? d.tabs.find((x) => x.tableId === t.id && x.status === "open") : undefined;
  const orders = s ? ordersFor(d, { sessionId: s.id }) : waiting ? ordersFor(d, { tabId: waiting.id }) : [];
  const live = orders.flatMap((o) => o.items.filter((i) => !i.voided));
  const ready = live.filter((i) => i.status === "ready").reduce((a, i) => a + i.qty, 0);
  const call = openCalls([t])[0];
  const prepaid = !!s && s.mode === "prepaid" && state !== "checkout";
  const left = s && prepaid ? prepaidLeftMs(s, now) : 0;
  const ot = s ? overtime(s, now) : null;
  const clock = !s ? "" : prepaid && left >= 0 ? fmtDur(left) : ot ? "+" + fmtDur(ot.ms) : fmtDur(playedMs(s, now));
  const total = s ? computeCharges(d, { sessionId: s.id }, now).subtotal : waiting ? computeCharges(d, { tabId: waiting.id }, now).subtotal : 0;
  const plan = d.ratePlans.find((p) => p.id === t.ratePlanId);
  const tone: Partial<Record<TableState, string>> = { playing: "text-ok", prepaid: "text-ok", ending: "text-ember", overtime: "text-danger", checkout: "text-gold", paused: "text-slate", reserved: "text-violet" };
  const note = call ? CALL_LABEL[call.kind] : ready ? `${ready} ready to serve` : "";
  return (
    <button onClick={onOpen} className={cx("flex w-full items-center gap-3 rounded-2xl border bg-surface px-3 py-3 text-left active:bg-surface2", state === "overtime" ? "border-danger/60" : state === "ending" ? "border-ember/60" : state === "checkout" ? "border-gold/60" : "border-line")}>
      <PoolBall n={t.number} className="h-11 w-11" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{s?.customer || t.name}</span>
        <span className={cx("block truncate text-xs", tone[state] ?? "text-mute")}>
          {s ? meta.label : state === "available" ? (plan ? `${peso(plan.hourlyRate).replace(".00", "")} per hour` : "Free") : meta.label}
          {note && <b className="text-amber"> · {note}</b>}
        </span>
      </span>
      {s ? (
        <span className="shrink-0 text-right">
          <span className={cx("num block font-display text-lg font-black leading-tight", state === "overtime" && "text-danger", state === "ending" && "text-ember", state === "paused" && "text-slate")}>{clock}</span>
          <span className="num block text-sm font-bold text-amber">{total === 0 && s.prepaidPaid > 0 ? <span className="text-ok">Paid</span> : peso(total).replace(".00", "")}</span>
        </span>
      ) : waiting ? (
        <span className="num shrink-0 text-sm font-black text-amber">{peso(total).replace(".00", "")}</span>
      ) : state === "closed" ? null : (
        <span className="shrink-0 rounded-xl bg-amber px-4 py-2 text-sm font-bold text-night">Start</span>
      )}
    </button>
  );
}

/** Five across and two down fills the cashier screen, so all ten tables are visible without scrolling. */
export const GRID = "sm:grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5 lg:gap-4 lg:[grid-auto-rows:minmax(15.5rem,calc((100dvh-8rem)/2))]";

const FILTERS = [
  { id: "all", label: "All", short: "All" },
  { id: "busy", label: "In use", short: "In use" },
  { id: "free", label: "Available", short: "Free" },
  { id: "attn", label: "Needs attention", short: "Alerts" },
] as const;

export default function Floor() {
  const d = useDB();
  const now = useNow(1000);
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const seen = useRef<Set<string>>(new Set());

  // prepaid countdown alerts at 10 and 5 min (the flag lives on the session so every device only fires once)
  useEffect(() => {
    for (const s of d.sessions) {
      if (s.status !== "active" || s.mode !== "prepaid") continue;
      const left = prepaidLeftMs(s, now);
      const fire = (key: "alerted10" | "alerted5") => {
        const k = s.id + key + s.prepaidMins;
        if (seen.current.has(k)) return;
        seen.current.add(k);
        actions.setAlert(s.id, key);
        if (d.settings.soundOn) beep(key === "alerted5" ? 3 : 2);
      };
      if (left <= 5 * 60000 && left > 0 && !s.alerted5) fire("alerted5");
      else if (left <= 10 * 60000 && left > 5 * 60000 && !s.alerted10) fire("alerted10");
    }
  }, [now, d]);

  const views = d.tables.map((t) => ({ t, ...tableView(d, t, now) }));
  const isFree = (st: TableState) => st === "available" || st === "reserved" || st === "closed";
  const needs = (st: TableState) => st === "ending" || st === "overtime" || st === "checkout";
  const calling = (v: (typeof views)[number]) => openCalls([v.t]).length > 0;
  const counts = { all: views.length, busy: views.filter((v) => !isFree(v.state)).length, free: views.filter((v) => isFree(v.state)).length, attn: views.filter((v) => needs(v.state) || calling(v)).length };
  const shown = views.filter((v) => (filter === "all" ? true : filter === "busy" ? !isFree(v.state) : filter === "free" ? isFree(v.state) : needs(v.state) || calling(v)));

  return (
    <div>
      <h1 className="sr-only">Tables</h1>
      <div className="mb-3 grid grid-cols-4 gap-1 rounded-2xl bg-surface p-1 sm:flex sm:gap-2 sm:bg-transparent sm:p-0">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={cx("flex min-h-12 flex-col items-center justify-center rounded-xl text-xs font-bold transition sm:min-h-11 sm:flex-row sm:gap-2 sm:rounded-full sm:border sm:px-4 sm:text-sm", filter === f.id ? "bg-amber text-night sm:border-amber sm:bg-amber/12 sm:text-amber" : "text-mute hover:text-ink sm:border-line sm:bg-surface")}
          >
            <span className="hidden sm:inline">{f.label}</span>
            <span className={cx("num text-base font-black leading-none sm:grid sm:h-6 sm:min-w-6 sm:place-items-center sm:rounded-full sm:bg-surface2 sm:px-1.5 sm:text-xs sm:text-ink", f.id === "attn" && counts.attn > 0 && filter !== f.id && "text-ember sm:!bg-ember sm:!text-white")}>{counts[f.id]}</span>
            <span className="text-[11px] font-semibold sm:hidden">{f.short}</span>
          </button>
        ))}
      </div>
      <div className="space-y-2 sm:hidden">
        {shown.map(({ t }) => <TableRow key={t.id} d={d} t={t} now={now} onOpen={() => setOpenId(t.id)} />)}
      </div>
      <div className={cx("max-sm:hidden", GRID)}>
        {shown.map(({ t }) => <TableCard key={t.id} d={d} t={t} now={now} onOpen={() => setOpenId(t.id)} />)}
      </div>
      {shown.length === 0 && (
        <div className="grid place-items-center rounded-2xl border border-dashed border-line py-16 text-mute"><Search size={28} className="mb-2" />No tables match this filter.</div>
      )}
      {openId && <TableSheet tableId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
