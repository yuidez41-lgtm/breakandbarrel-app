"use client";
import { useEffect, useRef, useState } from "react";
import { Bell, BellRing, ChevronDown, Smartphone, UtensilsCrossed } from "lucide-react";
import { toConfirm } from "@/lib/guest";
import { peso } from "@/lib/billing";
import { actions, useDB } from "@/lib/store";
import { CALL_LABEL, CALL_ROLES, openCalls } from "@/lib/calls";
import { alertsOn, disableAlerts, enableAlerts, notify, vibrate } from "@/lib/alerts";
import type { Staff } from "@/lib/types";
import { beep, Btn, cx, useNow } from "./ui";
import { PoolBall } from "./Floor";

const REPEAT_MS = 15_000; // keep ringing until somebody takes the call

/** Turns this phone's vibration and notifications on or off. */
export function AlertsToggle({ className = "", short }: { className?: string; short?: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(alertsOn()), []);
  return (
    <button
      aria-pressed={on}
      title={on ? "Phone alerts are on" : "Turn on phone alerts"}
      onClick={async () => { if (on) { disableAlerts(); setOn(false); } else { setOn(true); beep(1); await enableAlerts(); } }}
      className={cx("flex min-h-10 items-center justify-center gap-2 rounded-xl px-2.5 text-xs font-bold transition", on ? "bg-ok/15 text-ok" : "bg-amber text-night", className)}
    >
      {on ? <BellRing size={16} /> : <Bell size={16} />}
      <span className={short ? "hidden xl:inline" : ""}>{on ? "Alerts on" : "Turn on alerts"}</span>
    </button>
  );
}

/**
 * Cards for tables that need someone, on every signed-in device that should answer them.
 * "I'm on it" tells the other staff, and the guest, that the call is taken.
 */
export default function StaffAlerts({ user }: { user: Staff }) {
  const d = useDB();
  const now = useNow(5000);
  const [hidden, setHidden] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const lastRing = useRef(0);

  const calls = openCalls(d.tables).filter((c) => CALL_ROLES[c.kind].includes(user.role));
  const serves = ["waiter", "cashier", "manager", "owner"].includes(user.role);
  // food and drinks the kitchen or bar has finished, waiting to be taken to a table
  const ready = serves ? d.orders.flatMap((o) => {
    const items = o.items.filter((i) => !i.voided && i.status === "ready");
    if (!items.length) return [];
    const tableId = d.sessions.find((s) => s.id === o.sessionId)?.tableId ?? d.tabs.find((t) => t.id === o.tabId)?.tableId;
    const name = d.tables.find((t) => t.id === tableId)?.name ?? d.tabs.find((t) => t.id === o.tabId)?.name ?? "Order";
    return [{ id: o.id, name, items }];
  }) : [];

  const asks = serves ? toConfirm(d).map((r) => ({ r, table: d.tables.find((t) => t.id === r.tableId)?.name ?? "Table", total: r.lines.reduce((a, l) => a + l.price * l.qty, 0) })) : [];
  const waiting = calls.filter((c) => !c.by);
  const keys = [...asks.map((a) => "ask|" + a.r.id), ...waiting.map((c) => `${c.table.id}|${c.kind}|${c.at}`), ...ready.flatMap((r) => r.items.map((i) => "ready|" + i.id))].join(",");

  useEffect(() => {
    const list = keys ? keys.split(",") : [];
    const seen = (known.current ??= new Set());
    const fresh = list.filter((k) => !seen.has(k));
    fresh.forEach((k) => seen.add(k));
    const repeat = waiting.length + asks.length > 0 && Date.now() - lastRing.current >= REPEAT_MS;
    if (!fresh.length && !repeat) return;
    lastRing.current = Date.now();
    // a guest calling opens the cards; food being ready only opens them on a big screen
    if (fresh.length && (window.innerWidth >= 640 || waiting.length + asks.length > 0)) setHidden(false);
    else if (fresh.length) setHidden(true);
    if (d.settings.soundOn) beep(3);
    vibrate();
    const first = waiting[0];
    if (asks[0]) void notify(`${asks[0].table}: confirm a phone order`, peso(asks[0].total));
    else if (first) void notify(`${first.table.name}: ${CALL_LABEL[first.kind]}`, "Tap to open and answer");
    else if (ready[0]) void notify(`${ready[0].name}: order ready`, "Ready to be served");
    // `now` is a dependency so an unanswered call rings again
  }, [keys, now]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = asks.length + calls.length + ready.length;
  // the setter has a whole screen of calls already: ring, but do not cover it
  if (!total || user.role === "setter") return null;

  if (hidden) {
    return (
      <button onClick={() => setHidden(false)} className="pulse-soft fixed bottom-[4.75rem] right-3 z-40 flex items-center gap-1.5 rounded-full bg-ember px-3.5 py-2 text-sm font-black text-white shadow-xl md:bottom-5 md:px-5 md:py-3 md:text-base">
        <BellRing size={18} />{total} waiting
      </button>
    );
  }
  return (
    <div className="fixed inset-x-3 bottom-20 z-40 flex max-h-[60dvh] flex-col gap-2 overflow-y-auto sm:left-auto sm:w-[22rem] md:bottom-5">
      <button onClick={() => setHidden(true)} className="ml-auto flex items-center gap-1 rounded-full bg-surface2 px-3 py-1.5 text-xs font-bold text-mute shadow"><ChevronDown size={14} />Hide</button>
      {asks.map(({ r, table, total: sum }) => (
        <div key={r.id} role="alert" className="slide-up pulse-soft rounded-3xl border-2 border-amber bg-surface p-3 shadow-2xl">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber text-night"><Smartphone size={20} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2 font-display text-lg font-black leading-tight"><span>{table}</span><span className="num">{peso(sum)}</span></div>
              <div className="text-sm">{r.lines.map((l) => `${l.qty} x ${l.name}${l.note ? ` (${l.note})` : ""}`).join(", ")}</div>
              <div className="mt-1 text-xs font-bold text-amber">New phone. Ask the table: did you order this?</div>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Btn onClick={() => actions.rejectRequest(r.id, user.name)}>Reject</Btn>
            <Btn v="primary" onClick={() => actions.acceptRequest(r.id, user.name)}>Confirm</Btn>
          </div>
        </div>
      ))}
      {calls.map((c) => (
        <div key={c.table.id + c.kind} role="alert" className={cx("slide-up rounded-3xl border-2 bg-surface p-3 shadow-2xl", c.by ? "border-line" : "pulse-soft border-ember")}>
          <div className="flex items-center gap-3">
            <PoolBall n={c.table.number} />
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg font-black leading-tight">{c.table.name}</div>
              <div className={cx("text-sm font-bold", c.by ? "text-mute" : "text-ember")}>{CALL_LABEL[c.kind]}</div>
              <div className="text-xs text-mute">{c.by ? `${c.by} is on it` : now - c.at < 60_000 ? "Just now" : `${Math.floor((now - c.at) / 60_000)} min ago`}</div>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {!c.by && <Btn v="primary" onClick={() => actions.takeCall(c.table.id, c.kind, user.name)}>I&apos;m on it</Btn>}
            <Btn className={c.by ? "col-span-2" : ""} onClick={() => actions.endCall(c.table.id, c.kind)}>Done</Btn>
          </div>
        </div>
      ))}
      {ready.map((r) => (
        <div key={r.id} role="alert" className="slide-up rounded-3xl border-2 border-ok bg-surface p-3 shadow-2xl">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-ok text-night"><UtensilsCrossed size={20} /></span>
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg font-black leading-tight">{r.name}</div>
              <div className="text-sm text-ok">{r.items.map((i) => `${i.qty} x ${i.name}`).join(", ")}</div>
            </div>
          </div>
          <Btn className="mt-2 w-full" onClick={() => r.items.forEach((i) => actions.setItemStatus(i.id, "served"))}>Served</Btn>
        </div>
      ))}
    </div>
  );
}
