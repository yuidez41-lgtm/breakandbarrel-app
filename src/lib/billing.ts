import type { Session, Order, OrderItem } from "./types";

export const peso = (n: number) =>
  "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtDur = (ms: number) => {
  const neg = ms < 0;
  const s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (x: number) => String(x).padStart(2, "0");
  return `${neg ? "-" : ""}${p(h)}:${p(m)}:${p(sec)}`;
};

export const fmtTime = (t: number) =>
  new Date(t).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });

/** Elapsed play time in ms, excluding pauses. Derived from timestamps, never a counter. */
export function playedMs(s: Session, now: number): number {
  const end = s.endedAt ?? now;
  let paused = 0;
  for (const p of s.pauses) paused += Math.max(0, (p.to ?? end) - p.from);
  return Math.max(0, end - s.startedAt - paused);
}

export const isPaused = (s: Session) => s.pauses.some((p) => p.to === undefined);

export type TableState =
  | "available"
  | "playing"
  | "prepaid"
  | "ending"
  | "overtime"
  | "paused"
  | "checkout"
  | "reserved"
  | "closed";

export function sessionState(s: Session, now: number): TableState {
  if (s.status === "ended") return "checkout";
  if (isPaused(s)) return "paused";
  if (s.mode === "prepaid") {
    const left = s.prepaidMins * 60000 - playedMs(s, now);
    if (left < 0) return "overtime";
    if (left <= 10 * 60000) return "ending";
    return "prepaid";
  }
  return "playing";
}

export function prepaidLeftMs(s: Session, now: number) {
  return s.prepaidMins * 60000 - playedMs(s, now);
}

function roundMins(mins: number, roundTo: number, grace: number) {
  if (roundTo <= 1) return Math.ceil(mins - 1e-9);
  return Math.ceil(Math.max(0, mins - grace) / roundTo - 1e-9) * roundTo;
}

export interface TimeCharge {
  minutes: number; // billable minutes
  amount: number;
  prepaid: number;
  due: number; // amount still to collect for time
}

/** Minutes charged for time played past a prepaid block: grace first, then whole steps (e.g. 30 min). */
export function overtimeMins(over: number, roundTo: number, grace: number) {
  const x = Math.max(0, over - grace);
  return roundTo > 1 ? Math.ceil(x / roundTo - 1e-9) * roundTo : Math.ceil(x - 1e-9);
}

/** How much play time a payment buys, in whole steps (default 30 min). Never below the plan minimum when it can cover it. */
export function minsForAmount(amount: number, plan: { hourlyRate: number; roundingMins: number }) {
  const step = plan.roundingMins > 1 ? plan.roundingMins : 30;
  const mins = (amount / plan.hourlyRate) * 60;
  return Math.floor(mins / step + 1e-9) * step;
}

/** billable = max(round(end - start - pauses), minimum). Prepaid blocks are a floor. */
export function timeCharge(s: Session, now: number): TimeCharge {
  const mins = playedMs(s, now) / 60000;
  const p = s.plan;
  let billable = Math.max(roundMins(mins, p.roundingMins, p.graceMins), p.minimumMins);
  if (s.mode === "prepaid") {
    if (mins <= s.prepaidMins) billable = s.prepaidMins;
    else billable = s.prepaidMins + overtimeMins(mins - s.prepaidMins, p.roundingMins, p.graceMins);
  }
  const amount = Math.round((billable / 60) * p.hourlyRate * 100) / 100;
  return { minutes: billable, amount, prepaid: s.prepaidPaid, due: Math.max(0, amount - s.prepaidPaid) };
}

export const liveItems = (orders: Order[]): OrderItem[] =>
  orders.flatMap((o) => o.items.filter((i) => !i.voided));

export const itemsTotal = (orders: Order[]) =>
  liveItems(orders).reduce((a, i) => a + i.price * i.qty, 0);

export interface Overtime { ms: number; mins: number; charge: number }

/** Time played beyond a prepaid block, and what it adds to the bill (after the grace minutes). */
export function overtime(s: Session, now: number): Overtime | null {
  if (s.mode !== "prepaid") return null;
  const ms = playedMs(s, now) - s.prepaidMins * 60000;
  if (ms <= 0) return null;
  const mins = overtimeMins(ms / 60000, s.plan.roundingMins, s.plan.graceMins);
  return { ms, mins, charge: Math.round((mins / 60) * s.plan.hourlyRate * 100) / 100 };
}

export const fmtMins = (m: number) => {
  const h = Math.floor(m / 60), r = Math.round(m % 60);
  return h ? (r ? `${h}h ${r}m` : `${h} hr`) : `${r} min`;
};
