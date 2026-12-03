"use client";
import { useSyncExternalStore } from "react";
import type {
  DB, MenuItem, Order, OrderItem, Payment, PayMethod, Session, Bill, BillLine, Staff, RatePlan,
} from "./types";
import { seedDB } from "./seed";
import { migrate } from "./migrate";
import { itemsTotal, liveItems, playedMs, timeCharge } from "./billing";
import { applyOps, diffDB, type Op } from "./sync";
import { nowMs } from "./clock";

const KEY = "bb-db-v2";
const AUTH_KEY = "bb-auth-v1";
const uid = () => Math.random().toString(36).slice(2, 10) + nowMs().toString(36).slice(-4);

/* ---------- persistent DB store (offline-first: localStorage; synced across tabs) ---------- */
let db: DB | null = null;
const listeners = new Set<() => void>();

function load(): DB {
  if (db) return db;
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(KEY) : null;
    db = migrate(raw ? (JSON.parse(raw) as DB) : seedDB());
  } catch {
    db = seedDB();
  }
  return db;
}
const emit = () => listeners.forEach((l) => l());

/** Set by the sync client; receives every local change as ops to push to the server. */
let onLocalOps: (ops: Op[]) => void = () => {};
export const setOpsHandler = (f: (ops: Op[]) => void) => { onLocalOps = f; };
/** Replace local data with server data (or apply remote ops) without echoing back to the server. */
export function replaceDB(next: DB) { commit(migrate(next)); }
export function applyRemote(ops: Op[]) { commit(applyOps(structuredClone(load()), ops)); }

function commit(next: DB) {
  db = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  emit();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && e.newValue) {
      db = JSON.parse(e.newValue);
      emit();
    }
    if (e.key === AUTH_KEY) {
      authEmit();
    }
  });
}

const SERVER_DB = seedDB();
export function useDB(): DB {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => load(),
    () => SERVER_DB
  );
}
export const getDB = () => load();

function mutate(fn: (d: DB) => void) {
  const prev = load();
  const next = structuredClone(prev);
  fn(next);
  const ops = diffDB(prev, next);
  commit(next);
  if (ops.length) onLocalOps(ops);
}

/* ---------- auth (per device) ---------- */
const authListeners = new Set<() => void>();
const authEmit = () => authListeners.forEach((l) => l());
export function getAuthId(): string | null {
  try {
    return localStorage.getItem(AUTH_KEY);
  } catch {
    return null;
  }
}
export function useAuthId(): string | null {
  return useSyncExternalStore(
    (cb) => {
      authListeners.add(cb);
      return () => authListeners.delete(cb);
    },
    getAuthId,
    () => null
  );
}
export function loginPin(pin: string): Staff | null {
  const s = load().staff.find((x) => x.pin === pin);
  if (!s) return null;
  localStorage.setItem(AUTH_KEY, s.id);
  authEmit();
  audit(s.name, "login", "app");
  return s;
}
export function logout() {
  localStorage.removeItem(AUTH_KEY);
  authEmit();
}
export function verifyManagerPin(pin: string): Staff | null {
  const s = load().staff.find((x) => x.pin === pin && (x.role === "manager" || x.role === "owner"));
  return s ?? null;
}
export const isManager = (s?: Staff | null) => !!s && (s.role === "manager" || s.role === "owner");

function audit(actor: string, action: string, target: string, detail?: string) {
  mutate((d) => log(d, actor, action, target, detail));
}
function log(d: DB, actor: string, action: string, target: string, detail?: string) {
  d.audit.unshift({ id: uid(), at: nowMs(), actor, action, target, detail });
  d.audit = d.audit.slice(0, 500);
}

/* ---------- selectors ---------- */
export const activeSessionFor = (d: DB, tableId: string) =>
  d.sessions.find((s) => s.tableId === tableId && s.status !== "billed");
export const ordersFor = (d: DB, t: { sessionId?: string; tabId?: string }) =>
  d.orders.filter((o) => (t.sessionId ? o.sessionId === t.sessionId : o.tabId === t.tabId));
export const openShift = (d: DB) => d.shifts.find((s) => !s.closedAt);

/* ---------- table actions ---------- */
export const actions = {
  startSession(by: string, tableId: string, planId: string, mode: "open" | "prepaid", prepaidMins: number, customer: string) {
    mutate((d) => {
      if (activeSessionFor(d, tableId)) return;
      const plan = d.ratePlans.find((p) => p.id === planId) ?? d.ratePlans[0];
      const s: Session = {
        id: uid(), tableId, startedAt: nowMs(), pauses: [], mode,
        prepaidMins: mode === "prepaid" ? prepaidMins : 0, prepaidPaid: 0,
        plan: { ...plan }, customer, status: "active",
      };
      d.sessions.push(s);
      const t = d.tables.find((x) => x.id === tableId);
      if (t) t.reservedFor = undefined;
      log(d, by, "start", t?.name ?? tableId, `${mode}${mode === "prepaid" ? " " + prepaidMins + "m" : ""} @ ${plan.name}`);
    });
  },
  pause(by: string, sessionId: string, reason: string) {
    mutate((d) => {
      const s = d.sessions.find((x) => x.id === sessionId);
      if (!s || s.pauses.some((p) => p.to === undefined)) return;
      s.pauses.push({ from: nowMs(), reason });
      log(d, by, "pause", s.tableId, reason);
    });
  },
  resume(by: string, sessionId: string) {
    mutate((d) => {
      const s = d.sessions.find((x) => x.id === sessionId);
      const p = s?.pauses.find((x) => x.to === undefined);
      if (!s || !p) return;
      p.to = nowMs();
      log(d, by, "resume", s.tableId);
    });
  },
  extend(by: string, sessionId: string, mins: number) {
    mutate((d) => {
      const s = d.sessions.find((x) => x.id === sessionId);
      if (!s) return;
      if (s.mode === "open") {
        // moving from open time to a block: what they already owe (at least the plan minimum, in 30-min steps) plus the new block
        const step = s.plan.roundingMins > 1 ? s.plan.roundingMins : 30;
        const played = Math.ceil(playedMs(s, nowMs()) / 60000 / step) * step;
        s.mode = "prepaid"; s.prepaidMins = Math.max(s.plan.minimumMins, played) + mins;
      }
      else s.prepaidMins += mins;
      s.alerted10 = false; s.alerted5 = false;
      log(d, by, "extend", s.tableId, `+${mins}m`);
    });
  },
  setAlert(sessionId: string, key: "alerted10" | "alerted5") {
    mutate((d) => {
      const s = d.sessions.find((x) => x.id === sessionId);
      if (s) s[key] = true;
    });
  },
  transfer(by: string, sessionId: string, toTableId: string) {
    mutate((d) => {
      const s = d.sessions.find((x) => x.id === sessionId);
      if (!s || activeSessionFor(d, toTableId)) return;
      log(d, by, "transfer", s.tableId, `-> ${toTableId}`);
      s.tableId = toTableId;
    });
  },
  end(by: string, sessionId: string) {
    mutate((d) => {
      const s = d.sessions.find((x) => x.id === sessionId);
      if (!s || s.status !== "active") return;
      const now = nowMs();
      const p = s.pauses.find((x) => x.to === undefined);
      if (p) p.to = now;
      s.endedAt = now;
      s.status = "ended";
      log(d, by, "end", s.tableId);
    });
  },
  reopen(by: string, sessionId: string) {
    mutate((d) => {
      const s = d.sessions.find((x) => x.id === sessionId);
      if (!s || s.status !== "ended") return;
      // keep the gap as a logged pause so play time is unchanged
      s.pauses.push({ from: s.endedAt!, to: nowMs(), reason: "ended by mistake" });
      s.endedAt = undefined;
      s.status = "active";
      log(d, by, "reopen", s.tableId);
    });
  },
  voidSession(by: string, sessionId: string, reason: string) {
    mutate((d) => {
      const s = d.sessions.find((x) => x.id === sessionId);
      if (!s) return;
      d.sessions = d.sessions.filter((x) => x.id !== sessionId);
      d.orders = d.orders.filter((o) => o.sessionId !== sessionId);
      log(d, by, "void-session", s.tableId, reason);
    });
  },
  setTableStatus(by: string, tableId: string, closed: boolean, note = "") {
    mutate((d) => {
      const t = d.tables.find((x) => x.id === tableId);
      if (!t) return;
      t.closed = closed; t.closedNote = note;
      log(d, by, closed ? "close-table" : "open-table", t.name, note);
    });
  },
  reserveTable(tableId: string, name: string, time: string) {
    mutate((d) => {
      const t = d.tables.find((x) => x.id === tableId);
      if (t) t.reservedFor = name ? { name, time } : undefined;
    });
  },

  /* ---------- orders ---------- */
  openTab(by: string, name: string): string {
    const id = uid();
    mutate((d) => {
      d.tabs.push({ id, name: name || "Walk-in", status: "open", createdAt: nowMs() });
      log(d, by, "open-tab", name);
    });
    return id;
  },
  addItem(target: { sessionId?: string; tabId?: string }, item: MenuItem, qty = 1, note = "") {
    mutate((d) => {
      let o: Order | undefined = d.orders.find((x) =>
        target.sessionId ? x.sessionId === target.sessionId : x.tabId === target.tabId
      );
      if (!o) {
        o = { id: uid(), sessionId: target.sessionId, tabId: target.tabId, items: [] };
        d.orders.push(o);
      }
      const existing = o.items.find(
        (i) => i.menuItemId === item.id && !i.voided && i.status === "new" && (i.note ?? "") === note
      );
      if (existing) existing.qty += qty;
      else {
        const oi: OrderItem = {
          id: uid(), menuItemId: item.id, name: item.name, qty, price: item.price,
          note: note || undefined, station: item.station, status: item.station === "none" ? "served" : "new", at: nowMs(),
        };
        o.items.push(oi);
      }
      const mi = d.menu.find((x) => x.id === item.id);
      if (mi && mi.stock !== undefined) mi.stock = Math.max(0, mi.stock - qty);
    });
  },
  changeQty(orderItemId: string, delta: number) {
    mutate((d) => {
      for (const o of d.orders) {
        const i = o.items.find((x) => x.id === orderItemId);
        if (i) {
          i.qty = Math.max(1, i.qty + delta);
          const mi = d.menu.find((x) => x.id === i.menuItemId);
          if (mi && mi.stock !== undefined) mi.stock = Math.max(0, mi.stock - delta);
        }
      }
    });
  },
  removeNewItem(orderItemId: string) {
    mutate((d) => {
      for (const o of d.orders) {
        const i = o.items.find((x) => x.id === orderItemId);
        if (i) {
          const mi = d.menu.find((x) => x.id === i.menuItemId);
          if (mi && mi.stock !== undefined) mi.stock += i.qty;
          o.items = o.items.filter((x) => x.id !== orderItemId);
        }
      }
    });
  },
  voidItem(by: string, orderItemId: string, reason: string) {
    mutate((d) => {
      for (const o of d.orders) {
        const i = o.items.find((x) => x.id === orderItemId);
        if (i) {
          i.voided = { reason, by };
          log(d, by, "void-item", i.name, reason);
        }
      }
    });
  },
  setItemStatus(orderItemId: string, status: OrderItem["status"]) {
    mutate((d) => {
      for (const o of d.orders) {
        const i = o.items.find((x) => x.id === orderItemId);
        if (i) i.status = status;
      }
    });
  },
  setItemNote(orderItemId: string, note: string) {
    mutate((d) => {
      for (const o of d.orders) {
        const i = o.items.find((x) => x.id === orderItemId);
        if (i) i.note = note.trim() || undefined;
      }
    });
  },
  sendAll(target: { sessionId?: string; tabId?: string }) {
    mutate((d) => {
      for (const o of d.orders)
        if ((target.sessionId && o.sessionId === target.sessionId) || (target.tabId && o.tabId === target.tabId))
          for (const i of o.items) if (i.status === "new" && i.station !== "none") i.status = "preparing";
    });
  },

  /* ---------- shifts ---------- */
  openShift(by: string, startingCash: number) {
    mutate((d) => {
      if (openShift(d)) return;
      d.shifts.unshift({ id: uid(), openedAt: nowMs(), openedBy: by, startingCash, cashMoves: [] });
      log(d, by, "open-shift", "shift", String(startingCash));
    });
  },
  cashMove(by: string, amount: number, reason: string) {
    mutate((d) => {
      const s = openShift(d);
      if (!s) return;
      s.cashMoves.push({ id: uid(), at: nowMs(), amount, reason, by });
      log(d, by, "cash-move", "shift", `${amount} ${reason}`);
    });
  },
  closeShift(by: string, countedCash: number) {
    mutate((d) => {
      const s = openShift(d);
      if (!s) return;
      const r = shiftReport(d, s.id);
      s.closedAt = nowMs(); s.closedBy = by; s.countedCash = countedCash;
      s.expectedCash = r.expectedCash; s.variance = Math.round((countedCash - r.expectedCash) * 100) / 100;
      log(d, by, "close-shift", "shift", `variance ${s.variance}`);
    });
  },

  /* ---------- checkout ---------- */
  checkout(
    by: string, target: { sessionId?: string; tabId?: string },
    discount: { label: string; pct: number }, payments: Payment[]
  ): Bill | null {
    let bill: Bill | null = null;
    mutate((d) => {
      const shift = openShift(d);
      const c = computeCharges(d, target, nowMs());
      const discAmt = Math.round(c.subtotal * discount.pct) / 100;
      const total = Math.round((c.subtotal - discAmt) * 100) / 100;
      const paid = payments.reduce((a, p) => a + p.amount, 0);
      if (paid + 0.001 < total) return;
      const cashIn = payments.filter((p) => p.method === "cash").reduce((a, p) => a + p.amount, 0);
      const change = Math.min(cashIn, Math.max(0, Math.round((paid - total) * 100) / 100));
      const net: Payment[] = payments.filter((p) => p.amount > 0).map((p) =>
        p.method === "cash" ? { ...p, amount: Math.round((p.amount - change) * 100) / 100 } : p
      );
      bill = {
        id: uid(), no: d.settings.nextBillNo++, at: nowMs(), sessionId: target.sessionId, tabId: target.tabId,
        tableLabel: c.label, lines: c.lines, timeCharge: c.timeAmount, itemsTotal: c.itemsAmount,
        discountLabel: discount.pct ? discount.label : "", discount: discAmt, total,
        payments: net, change, cashier: by, shiftId: shift?.id, minutes: c.minutes,
      };
      d.bills.unshift(bill);
      if (target.sessionId) {
        const s = d.sessions.find((x) => x.id === target.sessionId);
        if (s) s.status = "billed";
      }
      if (target.tabId) {
        const t = d.tabs.find((x) => x.id === target.tabId);
        if (t) t.status = "billed";
      }
      log(d, by, "checkout", c.label, `#${bill.no} ${total}`);
    });
    return bill;
  },
  voidBill(by: string, billId: string, reason: string) {
    mutate((d) => {
      const b = d.bills.find((x) => x.id === billId);
      if (!b) return;
      d.bills = d.bills.filter((x) => x.id !== billId);
      log(d, by, "void-bill", `#${b.no}`, reason);
    });
  },

  /* ---------- reservations ---------- */
  addReservation(name: string, phone: string, time: string, partySize: number, tableId?: string, waitlist = false) {
    mutate((d) => {
      d.reservations.push({ id: uid(), name, phone, time, partySize, tableId, status: waitlist ? "waitlist" : "booked", createdAt: nowMs() });
      if (tableId && !waitlist) {
        const t = d.tables.find((x) => x.id === tableId);
        if (t) t.reservedFor = { name, time };
      }
    });
  },
  setReservation(id: string, status: "seated" | "cancelled") {
    mutate((d) => {
      const r = d.reservations.find((x) => x.id === id);
      if (!r) return;
      r.status = status;
      if (r.tableId) {
        const t = d.tables.find((x) => x.id === r.tableId);
        if (t) t.reservedFor = undefined;
      }
    });
  },

  /* ---------- settings ---------- */
  patchSettings(p: Partial<DB["settings"]>) {
    mutate((d) => void Object.assign(d.settings, p));
  },
  upsertRatePlan(p: RatePlan) {
    mutate((d) => {
      const i = d.ratePlans.findIndex((x) => x.id === p.id);
      if (i >= 0) d.ratePlans[i] = p; else d.ratePlans.push(p);
    });
  },
  setTablePlan(tableId: string, planId: string) {
    mutate((d) => { const t = d.tables.find((x) => x.id === tableId); if (t) t.ratePlanId = planId; });
  },
  upsertMenu(m: MenuItem) {
    mutate((d) => {
      const i = d.menu.findIndex((x) => x.id === m.id);
      if (i >= 0) d.menu[i] = m; else d.menu.push(m);
    });
  },
  deleteMenu(id: string) {
    mutate((d) => { d.menu = d.menu.filter((x) => x.id !== id); });
  },
  upsertStaff(s: Staff) {
    mutate((d) => {
      const i = d.staff.findIndex((x) => x.id === s.id);
      if (i >= 0) d.staff[i] = s; else d.staff.push(s);
    });
  },
  deleteStaff(id: string) {
    mutate((d) => { if (d.staff.length > 1) d.staff = d.staff.filter((x) => x.id !== id); });
  },
  patchTable(id: string, p: Partial<{ name: string; group: string; ratePlanId: string }>) {
    mutate((d) => { const t = d.tables.find((x) => x.id === id); if (t) Object.assign(t, p); });
  },
  addTable() {
    mutate((d) => {
      const n = Math.max(0, ...d.tables.map((t) => t.number)) + 1;
      d.tables.push({ id: "t" + uid(), number: n, name: `Table ${n}`, group: "Standard", ratePlanId: d.ratePlans[0].id });
    });
  },
  resetAll() {
    const fresh = seedDB();
    commit(fresh);
    onLocalOps([{ c: "reset", v: fresh }]);
  },
};

/* ---------- bill computation ---------- */
export function computeCharges(d: DB, target: { sessionId?: string; tabId?: string }, now: number) {
  const orders = ordersFor(d, target);
  const lines: BillLine[] = [];
  let timeAmount = 0, minutes: number | undefined, label = "";
  if (target.sessionId) {
    const s = d.sessions.find((x) => x.id === target.sessionId);
    if (s) {
      const t = d.tables.find((x) => x.id === s.tableId);
      label = (t?.name ?? "Table") + (s.customer ? ` · ${s.customer}` : "");
      const tc = timeCharge(s, now);
      timeAmount = tc.amount; minutes = tc.minutes;
      lines.push({
        label: `Table time (${Math.floor(tc.minutes / 60)}h ${Math.round(tc.minutes % 60)}m @ ₱${s.plan.hourlyRate}/hr)`,
        qty: 1, amount: tc.amount,
      });
    }
  } else if (target.tabId) {
    label = "Tab · " + (d.tabs.find((x) => x.id === target.tabId)?.name ?? "");
  }
  for (const i of liveItems(orders)) lines.push({ label: i.name, qty: i.qty, amount: i.price * i.qty });
  const itemsAmount = itemsTotal(orders);
  return { lines, timeAmount, itemsAmount, subtotal: timeAmount + itemsAmount, minutes, label };
}

/* ---------- reports ---------- */
export function sumPayments(bills: Bill[]) {
  const by: Record<PayMethod, number> = { cash: 0, gcash: 0, card: 0 };
  for (const b of bills) for (const p of b.payments) by[p.method] += p.amount;
  return by;
}

export function shiftReport(d: DB, shiftId: string) {
  const shift = d.shifts.find((s) => s.id === shiftId)!;
  const bills = d.bills.filter((b) => b.shiftId === shiftId);
  const pay = sumPayments(bills);
  const moves = shift.cashMoves.reduce((a, m) => a + m.amount, 0);
  return {
    shift, bills, pay,
    sales: bills.reduce((a, b) => a + b.total, 0),
    timeSales: bills.reduce((a, b) => a + b.timeCharge, 0),
    itemSales: bills.reduce((a, b) => a + b.itemsTotal, 0),
    discounts: bills.reduce((a, b) => a + b.discount, 0),
    moves,
    expectedCash: Math.round((shift.startingCash + pay.cash + moves) * 100) / 100,
  };
}
