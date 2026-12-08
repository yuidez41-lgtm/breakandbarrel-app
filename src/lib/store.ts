"use client";
import { useSyncExternalStore } from "react";
import type {
  CallKind, DB, GuestRequest, MenuItem, Order, OrderItem, Payment, PayMethod, Session, Bill, BillLine, Staff, RatePlan, Service, Ingredient, StockMoveType,
} from "./types";
import { refUsedOn } from "./payments";
import { seedDB } from "./seed";
import { migrate } from "./migrate";
import { passwordMatches, usernameOf } from "./password";
import { callWait } from "./calls";
import { fmtTime, liveItems, peso, playedMs, timeCharge } from "./billing";
import { applyOps, AUDIT_KEEP, diffDB, type Op } from "./sync";
import { MOVE_LABEL, stockLevels, unitCost, round } from "./inventory";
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
export function loginUser(username: string, password: string): Staff | null {
  const name = username.trim().toLowerCase().replace(/\s+/g, "");
  const s = load().staff.find((x) => usernameOf(x) === name && passwordMatches(x, password));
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
/** Waiters run tables and orders; money is taken by the cashier or a manager. */
export const canTakePayment = (s?: Staff | null) => isManager(s) || s?.role === "cashier";

function audit(actor: string, action: string, target: string, detail?: string) {
  mutate((d) => log(d, actor, action, target, detail));
}
function log(d: DB, actor: string, action: string, target: string, detail?: string) {
  d.audit.unshift({ id: uid(), at: nowMs(), actor, action, target, detail });
  d.audit = d.audit.slice(0, AUDIT_KEEP);
}
/** Who is signed in on this device, for changes that are not tied to a table. */
function actor(d: DB) {
  return d.staff.find((x) => x.id === getAuthId())?.name ?? "Shared screen";
}
/** "price 70 → 80, name A → B" for the fields that changed. */
function changes<T extends object>(before: T, after: T, fields: (keyof T & string)[]) {
  return fields.filter((f) => JSON.stringify(before[f]) !== JSON.stringify(after[f]))
    .map((f) => `${f} ${before[f] ?? "none"} → ${after[f] ?? "none"}`).join(", ");
}

/* ---------- selectors ---------- */
export const activeSessionFor = (d: DB, tableId: string) =>
  d.sessions.find((s) => s.tableId === tableId && s.status !== "billed");
export const ordersFor = (d: DB, t: { sessionId?: string; tabId?: string }) =>
  d.orders.filter((o) => (t.sessionId ? o.sessionId === t.sessionId : o.tabId === t.tabId));
export const openShift = (d: DB) => d.shifts.find((s) => !s.closedAt);
/** Tables still running or unpaid, and walk-in orders not yet paid. A shift cannot close while there are any. */
export const openBills = (d: DB) => [
  ...d.sessions.filter((s) => s.status !== "billed").map((s) => d.tables.find((t) => t.id === s.tableId)?.name ?? "A table"),
  ...d.tabs.filter((t) => t.status === "open" && ordersFor(d, { tabId: t.id }).some((o) => o.items.some((i) => !i.voided && !i.billId))).map((t) => t.name),
];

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
      for (const tab of d.tabs.filter((x) => x.tableId === tableId && x.status === "open")) {
        for (const o of d.orders) if (o.tabId === tab.id) o.sessionId = s.id;
        d.tabs = d.tabs.filter((x) => x.id !== tab.id);
      }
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
        const step = Math.max(1, s.plan.roundingMins);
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
      // nothing left to collect (paid in advance): free the table straight away
      if (s.prepaidPaid > 0 && computeCharges(d, { sessionId }, now).subtotal <= 0) s.status = "billed";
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
      // food already sent to be made was still used, even though the bill goes away
      for (const i of ordersFor(d, { sessionId }).flatMap((o) => o.items)) {
        if (i.status === "new" || !i.used) continue;
        for (const [ingredientId, qty] of i.used) {
          const cost = d.ingredients.find((x) => x.id === ingredientId)?.cost ?? 0;
          d.stockMoves.push({ id: uid(), at: nowMs(), ingredientId, type: "waste", qty: -qty * i.qty, cost, by, note: `Voided session: ${i.name}` });
        }
      }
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
  addItem(target: { sessionId?: string; tabId?: string }, item: MenuItem, qty = 1, note = "", service: Service = "dine-in") {
    mutate((d) => putItem(d, target, item, qty, note, service));
  },
  /** An order sent by the guest from the tablet on their table: it goes straight to the bar and kitchen. */
  kioskOrder(tableId: string, lines: { menuId: string; qty: number; note: string }[], service: Service) {
    mutate((d) => {
      const t = d.tables.find((x) => x.id === tableId);
      if (!t) return;
      const s = activeSessionFor(d, tableId);
      let target: { sessionId?: string; tabId?: string };
      if (s) target = { sessionId: s.id };
      else {
        let tab = d.tabs.find((x) => x.tableId === tableId && x.status === "open");
        if (!tab) {
          tab = { id: uid(), name: t.name, status: "open", createdAt: nowMs(), tableId };
          d.tabs.push(tab);
        }
        target = { tabId: tab.id };
      }
      for (const l of lines) {
        const item = d.menu.find((m) => m.id === l.menuId && m.active);
        if (!item) continue;
        const qty = item.stock === undefined ? l.qty : Math.min(l.qty, item.stock);
        if (qty > 0) putItem(d, target, item, qty, l.note, service, true);
      }
      log(d, "Tablet", "kiosk-order", t.name, service);
    });
  },
  /** A waiter confirms an order from a customer's phone (or a confirmed phone's next one goes through). */
  acceptRequest(id: string, by?: string) {
    mutate((d) => {
      const r: GuestRequest | undefined = d.requests.find((x) => x.id === id);
      if (!r || r.status !== "waiting" || !d.sessions.some((s) => s.id === r.sessionId && s.status === "active")) return;
      r.status = "accepted";
      r.by = by ?? "Confirmed phone";
      const target = { sessionId: r.sessionId };
      // fixed ids: if two devices pass the same order on, they write the same records, never two plates
      r.lines.forEach((l, n) => {
        const item = d.menu.find((m) => m.id === l.menuId);
        const itemId = `${r.id}-${n}`;
        if (!item || ordersFor(d, target).some((o) => o.items.some((i) => i.id === itemId))) return;
        putItem(d, target, item, l.qty, l.note ?? "", "dine-in", true, itemId);
      });
      log(d, r.by, "guest-order", d.tables.find((t) => t.id === r.tableId)?.name ?? "Table", by ? "confirmed" : "from a confirmed phone");
    });
  },
  rejectRequest(id: string, by: string) {
    mutate((d) => {
      const r = d.requests.find((x) => x.id === id);
      if (!r || r.status !== "waiting") return;
      r.status = "rejected";
      r.by = by;
      log(d, by, "guest-reject", d.tables.find((t) => t.id === r.tableId)?.name ?? "Table", r.lines.map((l) => `${l.qty} x ${l.name}`).join(", "));
    });
  },
  /** The guest presses a call button. Ignored while that call is open or was only just finished. */
  callStaff(tableId: string, kind: CallKind) {
    mutate((d) => {
      const t = d.tables.find((x) => x.id === tableId);
      const old = t?.calls?.[kind];
      if (!t || (old && !old.doneAt) || callWait(old, nowMs()) > 0) return;
      t.calls = { ...t.calls, [kind]: { at: nowMs() } };
    });
  },
  takeCall(tableId: string, kind: CallKind, by: string) {
    mutate((d) => {
      const c = d.tables.find((x) => x.id === tableId)?.calls?.[kind];
      if (c && !c.doneAt && !c.by) c.by = by;
    });
  },
  /** Answered by staff, or cancelled by the guest. */
  endCall(tableId: string, kind: CallKind) {
    mutate((d) => {
      const c = d.tables.find((x) => x.id === tableId)?.calls?.[kind];
      if (c && !c.doneAt) c.doneAt = nowMs();
    });
  },
  setItemService(orderItemId: string, service: Service) {
    mutate((d) => {
      for (const o of d.orders) {
        const i = o.items.find((x) => x.id === orderItemId);
        if (i) i.service = service === "takeout" ? "takeout" : undefined;
      }
    });
  },
  changeQty(orderItemId: string, delta: number) {
    mutate((d) => {
      for (const o of d.orders) {
        const i = o.items.find((x) => x.id === orderItemId);
        if (i) {
          const was = i.qty;
          i.qty = Math.max(1, i.qty + delta);
          if (i.qty < was) log(d, actor(d), "reduce-item", i.name, `${was} → ${i.qty}`);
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
          log(d, actor(d), "remove-item", i.name, `${i.qty} before sending`);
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
        if (!i) continue;
        i.status = status;
        const now = nowMs();
        if (status === "preparing") i.sentAt ??= now;
        if (status === "ready") i.readyAt ??= now;
        if (status === "served") { i.readyAt ??= now; i.servedAt ??= now; }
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
          for (const i of o.items) if (i.status === "new" && i.station !== "none") { i.status = "preparing"; i.sentAt = nowMs(); }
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
  closeShift(by: string, countedCash: number, counted: Partial<Record<PayMethod, number>> = {}) {
    mutate((d) => {
      const s = openShift(d);
      if (!s || openBills(d).length) return;
      const r = shiftReport(d, s.id);
      s.closedAt = nowMs(); s.closedBy = by; s.countedCash = countedCash;
      s.counted = counted;
      s.expectedCash = r.expectedCash; s.variance = Math.round((countedCash - r.expectedCash) * 100) / 100;
      log(d, by, "close-shift", "shift", `variance ${s.variance}`);
    });
  },

  /* ---------- checkout ---------- */
  checkout(
    by: string, target: { sessionId?: string; tabId?: string },
    discount: { label: string; pct: number }, payments: Payment[], message = ""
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
      let left = change; // change comes out of the cash payments only
      const net: Payment[] = payments.filter((p) => p.amount > 0).map((p) => {
        if (p.method !== "cash" || left <= 0) return p;
        const take = Math.min(left, p.amount);
        left = Math.round((left - take) * 100) / 100;
        return { ...p, amount: Math.round((p.amount - take) * 100) / 100 };
      });
      const seen = new Set<string>();
      for (const p of payments) {
        if (!p.ref) continue;
        const key = p.ref.replace(/[^a-z0-9]/gi, "").toLowerCase();
        const earlier = refUsedOn(d.bills, p.ref);
        if (earlier || seen.has(key)) log(d, by, "reused-ref", p.ref, earlier ? `already on bill #${earlier.no}` : "twice on one bill");
        seen.add(key);
      }
      const s = target.sessionId ? d.sessions.find((x) => x.id === target.sessionId) : undefined;
      const notes: string[] = [];
      for (const p of s?.pauses ?? []) {
        if (p.reason) notes.push(`Paused ${fmtTime(p.from)}${p.to ? " to " + fmtTime(p.to) : ""}: ${p.reason}`);
      }
      for (const i of ordersFor(d, target).flatMap((o) => o.items)) {
        if (i.voided && !i.billId) notes.push(`Removed ${i.qty} x ${i.name}: ${i.voided.reason}`);
      }
      if (message.trim()) notes.push(message.trim());
      bill = {
        id: uid(), no: d.settings.nextBillNo++, at: nowMs(), sessionId: target.sessionId, tabId: target.tabId,
        tableLabel: c.label, lines: c.lines, timeCharge: c.timeAmount, itemsTotal: c.itemsAmount,
        discountLabel: discount.pct ? discount.label : "", discount: discAmt, total,
        payments: net, change, tendered: cashIn || undefined, cashier: by, shiftId: shift?.id, minutes: c.minutes,
        service: c.service, notes,
      };
      d.bills.unshift(bill);
      for (const o of ordersFor(d, target)) for (const i of o.items) if (!i.voided && !i.billId) i.billId = bill.id;
      if (s) {
        // a prepaid table that is still playing stays open: this only records what has been collected
        if (s.mode === "prepaid" && s.status === "active") s.prepaidPaid = Math.round((s.prepaidPaid + c.timeAmount) * 100) / 100;
        else s.status = "billed";
      }
      if (target.tabId) {
        const t = d.tabs.find((x) => x.id === target.tabId);
        if (t) t.status = "billed";
      }
      log(d, by, "checkout", c.label, `#${bill.no} ${total}`);
      if (discAmt) log(d, by, "discount", c.label, `#${bill.no} ${discount.label} -${discAmt}`);
    });
    return bill;
  },
  voidBill(by: string, billId: string, reason: string) {
    mutate((d) => {
      const b = d.bills.find((x) => x.id === billId);
      if (!b) return;
      d.bills = d.bills.filter((x) => x.id !== billId);
      const s = d.sessions.find((x) => x.id === b.sessionId);
      if (s && s.status !== "billed") {
        s.prepaidPaid = Math.max(0, Math.round((s.prepaidPaid - b.timeCharge) * 100) / 100);
        for (const o of d.orders) for (const i of o.items) if (i.billId === billId) i.billId = undefined;
      }
      log(d, by, "void-bill", `#${b.no}`, reason);
    });
  },

  /* ---------- reservations ---------- */
  addReservation(name: string, phone: string, time: string, partySize: number, tableId?: string, waitlist = false, date?: string) {
    mutate((d) => {
      d.reservations.push({ id: uid(), name, phone, time, date, partySize, tableId, status: waitlist ? "waitlist" : "booked", createdAt: nowMs() });
      // only today's bookings mark a table as reserved on the floor
      if (tableId && !waitlist && (!date || date === dayKey(nowMs()))) {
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
    mutate((d) => {
      const changed = Object.keys(p).filter((k) => JSON.stringify(d.settings[k as keyof DB["settings"]]) !== JSON.stringify(p[k as keyof DB["settings"]]));
      Object.assign(d.settings, p);
      if (changed.length) log(d, actor(d), "change-settings", changed.join(", "));
    });
  },
  upsertRatePlan(p: RatePlan) {
    mutate((d) => {
      const i = d.ratePlans.findIndex((x) => x.id === p.id);
      const what = i >= 0 ? changes(d.ratePlans[i], p, ["name", "hourlyRate", "minimumMins", "roundingMins", "graceMins"]) : "added";
      if (i >= 0) d.ratePlans[i] = p; else d.ratePlans.push(p);
      if (what) log(d, actor(d), "change-rate", p.name, what);
    });
  },
  setTablePlan(tableId: string, planId: string) {
    mutate((d) => {
      const t = d.tables.find((x) => x.id === tableId);
      if (!t || t.ratePlanId === planId) return;
      t.ratePlanId = planId;
      log(d, actor(d), "change-rate", t.name, d.ratePlans.find((p) => p.id === planId)?.name);
    });
  },
  upsertMenu(m: MenuItem) {
    mutate((d) => {
      const i = d.menu.findIndex((x) => x.id === m.id);
      const old = d.menu[i];
      const what = old ? changes(old, m, ["name", "price", "cost", "stock", "active"]) + (JSON.stringify(old.recipe ?? []) !== JSON.stringify(m.recipe ?? []) ? " recipe changed" : "") : `added at ${m.price}`;
      if (i >= 0) d.menu[i] = m; else d.menu.push(m);
      if (what.trim()) log(d, actor(d), "change-menu", m.name, what.trim());
    });
  },
  deleteMenu(id: string) {
    mutate((d) => {
      const m = d.menu.find((x) => x.id === id);
      d.menu = d.menu.filter((x) => x.id !== id);
      if (m) log(d, actor(d), "change-menu", m.name, "deleted");
    });
  },

  /* ---------- stock ---------- */
  /** New or changed ingredient; `starting` is only used when it is new. */
  upsertIngredient(g: Ingredient, starting = 0) {
    mutate((d) => {
      const i = d.ingredients.findIndex((x) => x.id === g.id);
      if (i >= 0) {
        const what = changes(d.ingredients[i], g, ["name", "unit", "cost", "low"]);
        d.ingredients[i] = g;
        if (what) log(d, actor(d), "change-stock-item", g.name, what);
      } else {
        d.ingredients.push(g);
        if (starting) d.stockMoves.push({ id: uid(), at: nowMs(), ingredientId: g.id, type: "opening", qty: starting, cost: g.cost, by: actor(d) });
        log(d, actor(d), "change-stock-item", g.name, "added");
      }
    });
  },
  /** Refused while a recipe still uses it. */
  deleteIngredient(id: string) {
    mutate((d) => {
      const g = d.ingredients.find((x) => x.id === id);
      if (!g || d.menu.some((m) => m.recipe?.some((r) => r.ingredientId === id))) return;
      d.ingredients = d.ingredients.filter((x) => x.id !== id);
      log(d, actor(d), "change-stock-item", g.name, "deleted");
    });
  },
  /**
   * Delivery, wastage, spillage, expired or staff consumption: `qty` is the amount that came in or went out.
   * For a stock count, `qty` is what was really counted; the difference is what gets recorded.
   */
  stockMove(ingredientId: string, type: StockMoveType, qty: number, note = "", newCost?: number) {
    mutate((d) => {
      const g = d.ingredients.find((x) => x.id === ingredientId);
      if (!g || !Number.isFinite(qty) || qty < 0 || (qty === 0 && type !== "count")) return;
      if (type === "delivery" && newCost !== undefined && newCost >= 0) g.cost = newCost;
      const signed = type === "count" ? round(qty - (stockLevels(d).get(ingredientId) ?? 0))
        : type === "delivery" || type === "opening" ? qty : -qty;
      const by = actor(d);
      d.stockMoves.push({ id: uid(), at: nowMs(), ingredientId, type, qty: signed, cost: g.cost, by, note: note.trim() || undefined });
      log(d, by, "stock", g.name, `${MOVE_LABEL[type]} ${signed > 0 ? "+" : ""}${signed} ${g.unit}`);
    });
  },
  renameCategory(from: string, to: string) {
    mutate((d) => { for (const m of d.menu) if (m.category === from) m.category = to; });
  },
  upsertStaff(s: Staff) {
    mutate((d) => {
      const i = d.staff.findIndex((x) => x.id === s.id);
      const old = d.staff[i];
      // passwords and PINs are never written into the log
      const what = old
        ? [changes(old, s, ["name", "role", "username"]), old.pin !== s.pin ? "PIN changed" : "", old.passHash !== s.passHash ? "password changed" : ""].filter(Boolean).join(", ")
        : `added as ${s.role}`;
      const by = actor(d);
      if (i >= 0) d.staff[i] = s; else d.staff.push(s);
      if (what) log(d, by, "change-staff", s.name, what);
    });
  },
  deleteStaff(id: string) {
    mutate((d) => {
      const s = d.staff.find((x) => x.id === id);
      if (!s || d.staff.length <= 1) return;
      const by = actor(d);
      d.staff = d.staff.filter((x) => x.id !== id);
      log(d, by, "change-staff", s.name, "removed");
    });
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
  /** Throws away trial sales and sessions before opening for real; menu, rates, tables, staff and settings stay. */
  clearSales() {
    const d = load();
    // what is on the shelf now becomes the new starting stock, as the trial orders disappear
    const level = stockLevels(d);
    const fresh: DB = {
      ...d,
      stockMoves: d.ingredients.filter((g) => level.get(g.id)).map((g) => ({ id: uid(), at: nowMs(), ingredientId: g.id, type: "opening" as const, qty: level.get(g.id)!, cost: g.cost, by: actor(d) })),
      settings: { ...d.settings, nextBillNo: 1 },
      tables: d.tables.map((t) => ({ ...t, calls: undefined })),
      sessions: [], tabs: [], orders: [], bills: [], shifts: [], reservations: [], audit: [], requests: [],
    };
    commit(fresh);
    onLocalOps([{ c: "reset", v: fresh }]);
  },
  resetAll() {
    const fresh = seedDB();
    commit(fresh);
    onLocalOps([{ c: "reset", v: fresh }]);
  },
};

/* ---------- orders ---------- */
function putItem(
  d: DB, target: { sessionId?: string; tabId?: string }, item: MenuItem, qty: number, note: string, service: Service, kiosk = false, itemId?: string
) {
  let o: Order | undefined = ordersFor(d, target)[0];
  if (!o) {
    o = { id: uid(), sessionId: target.sessionId, tabId: target.tabId, items: [] };
    d.orders.push(o);
  }
  const status: OrderItem["status"] = item.station === "none" ? "served" : kiosk ? "preparing" : "new";
  const existing = o.items.find(
    (i) => i.menuItemId === item.id && !i.voided && !i.billId && i.status === "new" && status === "new"
      && (i.note ?? "") === note && (i.service ?? "dine-in") === service
  );
  if (existing) existing.qty += qty;
  else {
    o.items.push({
      id: itemId ?? uid(), menuItemId: item.id, name: item.name, qty, price: item.price, note: note || undefined,
      station: item.station, status, at: nowMs(), service: service === "takeout" ? "takeout" : undefined, kiosk: kiosk || undefined,
      used: item.recipe?.length ? item.recipe.map((r): [string, number] => [r.ingredientId, r.qty]) : undefined,
      cost: unitCost(item, d.ingredients), sentAt: status === "preparing" ? nowMs() : undefined,
    });
  }
  const mi = d.menu.find((x) => x.id === item.id);
  if (mi && mi.stock !== undefined) mi.stock = Math.max(0, mi.stock - qty);
}

export const dayKey = (t: number) => {
  const x = new Date(t);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

/* ---------- bill computation ---------- */
/** What is still to be paid for a table or walk-in tab: anything already on an earlier bill is left out. */
export function computeCharges(d: DB, target: { sessionId?: string; tabId?: string }, now: number) {
  const items = liveItems(ordersFor(d, target)).filter((i) => !i.billId);
  const lines: BillLine[] = [];
  let timeAmount = 0, minutes: number | undefined, label = "", playing = false;
  if (target.sessionId) {
    const s = d.sessions.find((x) => x.id === target.sessionId);
    if (s) {
      playing = true;
      const t = d.tables.find((x) => x.id === s.tableId);
      label = (t?.name ?? "Table") + (s.customer ? ` · ${s.customer}` : "");
      const tc = timeCharge(s, now);
      timeAmount = Math.max(0, Math.round((tc.amount - s.prepaidPaid) * 100) / 100);
      minutes = tc.minutes;
      if (timeAmount > 0) {
        lines.push({
          label: `Table time (${Math.floor(tc.minutes / 60)}h ${Math.round(tc.minutes % 60)}m @ ₱${s.plan.hourlyRate}/hr)`,
          qty: 1, amount: timeAmount, note: s.prepaidPaid > 0 ? `${peso(s.prepaidPaid)} already paid` : undefined,
        });
      }
    }
  } else if (target.tabId) {
    const tab = d.tabs.find((x) => x.id === target.tabId);
    label = tab?.tableId ? tab.name : "Tab · " + (tab?.name ?? "");
  }
  for (const i of items) lines.push({ label: i.name, qty: i.qty, amount: i.price * i.qty, note: i.note, takeout: i.service === "takeout" || undefined });
  const itemsAmount = items.reduce((a, i) => a + i.price * i.qty, 0);
  const out = items.some((i) => i.service === "takeout");
  const inside = playing || items.some((i) => i.service !== "takeout");
  const service = out && inside ? "DINE IN + TAKE OUT" : out ? "TAKE OUT" : "DINE IN";
  return { lines, timeAmount, itemsAmount, subtotal: Math.round((timeAmount + itemsAmount) * 100) / 100, minutes, label, service };
}

/* ---------- reports ---------- */
export function sumPayments(bills: Bill[]) {
  const by: Record<PayMethod, number> = { cash: 0, gcash: 0, card: 0, maya: 0, qrph: 0, bank: 0 };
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
