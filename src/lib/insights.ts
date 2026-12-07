/** Owner reports worked out from the saved sales, sessions, orders and activity log. */
import type { DB } from "./types";
import { playedMs } from "./billing";

export const LATE_MINS = 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Sales and cost of every paid item. `cost` is missing when any serving sold had no cost set. */
export function itemProfit(d: DB, from: number) {
  const paid = new Set(d.bills.filter((b) => b.at >= from).map((b) => b.id));
  const m = new Map<string, { name: string; qty: number; sales: number; cost?: number; unknown?: boolean }>();
  for (const i of d.orders.flatMap((o) => o.items)) {
    if (i.voided || !i.billId || !paid.has(i.billId)) continue;
    const e = m.get(i.name) ?? { name: i.name, qty: 0, sales: 0, cost: 0 };
    e.qty += i.qty;
    e.sales = r2(e.sales + i.price * i.qty);
    if (i.cost === undefined) e.unknown = true;
    else e.cost = r2(e.cost! + i.cost * i.qty);
    m.set(i.name, e);
  }
  return [...m.values()]
    .map((e) => {
      const cost = e.unknown ? undefined : e.cost;
      const profit = cost === undefined ? undefined : r2(e.sales - cost);
      return { name: e.name, qty: e.qty, sales: e.sales, cost, profit, margin: profit === undefined || !e.sales ? undefined : Math.round((profit / e.sales) * 100) };
    })
    .sort((a, b) => (b.profit ?? -Infinity) - (a.profit ?? -Infinity) || b.sales - a.sales);
}

/** Idle time is measured against the hours the hall was really active: first game start to last game end, per day. */
export function tableUse(d: DB, from: number, now: number) {
  const sessions = d.sessions.filter((s) => s.startedAt >= from);
  const days = new Map<string, [number, number]>();
  for (const s of sessions) {
    // a shift that runs past midnight belongs to the evening it started
    const key = new Date(s.startedAt - 6 * 3_600_000).toDateString();
    const end = s.endedAt ?? now;
    const w = days.get(key);
    days.set(key, w ? [Math.min(w[0], s.startedAt), Math.max(w[1], end)] : [s.startedAt, end]);
  }
  const openMins = [...days.values()].reduce((a, [x, y]) => a + (y - x) / 60000, 0);
  const bills = d.bills.filter((b) => b.at >= from);
  const rows = d.tables.map((t) => {
    const mine = sessions.filter((s) => s.tableId === t.id);
    const usedMins = mine.reduce((a, s) => a + playedMs(s, s.endedAt ?? now) / 60000, 0);
    const ids = new Set(mine.map((s) => s.id));
    return {
      name: t.name, games: mine.length, usedMins,
      idleMins: Math.max(0, openMins - usedMins),
      usedPct: openMins ? Math.min(100, Math.round((usedMins / openMins) * 100)) : 0,
      sales: r2(bills.filter((b) => b.sessionId && ids.has(b.sessionId)).reduce((a, b) => a + b.total, 0)),
    };
  });
  const used = rows.reduce((a, r) => a + r.usedMins, 0);
  return {
    rows: [...rows].sort((a, b) => a.usedMins - b.usedMins), // idlest first
    usedPct: openMins && rows.length ? Math.min(100, Math.round((used / (openMins * rows.length)) * 100)) : 0,
    idleMins: rows.reduce((a, r) => a + r.idleMins, 0),
  };
}

export function kitchenDelays(d: DB, from: number, now: number) {
  const list = d.orders.flatMap((o) => o.items)
    .filter((i) => i.station !== "none" && !i.voided && i.sentAt !== undefined && i.sentAt >= from && (i.readyAt !== undefined || i.status === "preparing"))
    .map((i) => ({
      name: i.name, qty: i.qty, station: i.station, at: i.sentAt!,
      mins: Math.round(((i.readyAt ?? now) - i.sentAt!) / 60000), waiting: i.readyAt === undefined,
    }));
  const done = list.filter((x) => !x.waiting);
  return {
    count: list.length,
    late: list.filter((x) => x.mins > LATE_MINS).length,
    average: done.length ? Math.round(done.reduce((a, x) => a + x.mins, 0) / done.length) : 0,
    slowest: [...list].sort((a, b) => b.mins - a.mins).slice(0, 10),
  };
}

export function staffActivity(d: DB, from: number) {
  const m = new Map<string, { name: string; bills: number; collected: number; discounts: number; voids: number; changes: number }>();
  const of = (name: string) => m.get(name) ?? m.set(name, { name, bills: 0, collected: 0, discounts: 0, voids: 0, changes: 0 }).get(name)!;
  for (const b of d.bills) {
    if (b.at < from) continue;
    const s = of(b.cashier);
    s.bills++; s.collected = r2(s.collected + b.total); s.discounts = r2(s.discounts + b.discount);
  }
  for (const a of d.audit) {
    if (a.at < from || a.actor === "Tablet") continue;
    if (a.action.startsWith("void")) of(a.actor).voids++;
    else if (/^(change-|stock|remove-item|reduce-item|cash-move)/.test(a.action)) of(a.actor).changes++;
  }
  return [...m.values()].sort((a, b) => b.collected - a.collected);
}
