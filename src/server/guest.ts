/**
 * The only door a customer's phone has into the shop's data. It never returns sales, staff,
 * other tables or the sync key: just the menu and this phone's own orders for this table.
 */
import crypto from "node:crypto";
import type { CallKind, DB, GuestRequest } from "@/lib/types";
import { GUEST_LIMITS, type GuestView } from "@/lib/guest";
import { callWait } from "@/lib/calls";
import type { Op } from "@/lib/sync";
import { cloudMode, cloudPush, cloudSeq, cloudSnapshot } from "./cloud";
import { databaseAllowed } from "./deploy";
import { pushOps, srv } from "./state";

// many phones ask for news every few seconds; the whole database is read again only after something changed
let cached: { db: DB | null; seq: number; at: number } | null = null;

async function shopDB(fresh = false): Promise<DB | null> {
  // same rule as for staff: on the internet nothing opens without the shop's database and key
  if (!databaseAllowed() || (process.env.VERCEL && (!cloudMode() || !process.env.BB_SYNC_KEY?.trim()))) return null;
  if (!cloudMode()) return srv().db;
  if (!fresh && cached && Date.now() - cached.at < 4000) return cached.db;
  if (!cached || cached.seq !== (await cloudSeq())) cached = { ...(await cloudSnapshot()), at: 0 };
  cached.at = Date.now();
  return cached.db;
}

async function write(ops: Op[]) {
  if (cloudMode()) await cloudPush("guest", ops);
  else pushOps("guest", ops);
  cached = null;
}

const find = (d: DB, tableNo: number) => {
  const table = d.tables.find((t) => t.number === tableNo);
  const session = table && d.sessions.find((s) => s.tableId === table.id && s.status === "active");
  return { table, session };
};

export const validPhone = (p: unknown): p is string => typeof p === "string" && /^[a-z0-9]{12,40}$/.test(p);

export async function guestView(tableNo: number, phone: string, withMenu: boolean): Promise<GuestView | null> {
  const d = await shopDB();
  if (!d) return null;
  const { table, session } = find(d, tableNo);
  if (!table) return null;
  const items = new Map(d.orders.filter((o) => o.sessionId === session?.id).flatMap((o) => o.items).map((i) => [i.id, i]));
  const mine = session ? (d.requests ?? []).filter((r) => r.sessionId === session.id && r.phone === phone).sort((a, b) => b.at - a.at) : [];
  return {
    shop: d.settings.businessName,
    table: table.name,
    open: !!session,
    menu: withMenu
      ? d.menu.filter((m) => m.active).map((m) => ({ id: m.id, name: m.name, category: m.category, price: m.price, photo: m.photo, out: !!m.soldOut || m.stock === 0 }))
      : undefined,
    orders: mine.map((r) => {
      const made = r.lines.map((_, n) => items.get(`${r.id}-${n}`)).filter((i) => i && !i.voided);
      const status = r.status !== "accepted" ? r.status
        : made.every((i) => i!.status === "served") ? "served" : made.some((i) => i!.status === "ready") ? "ready" : "preparing";
      return { id: r.id, at: r.at, status, total: r.lines.reduce((a, l) => a + l.price * l.qty, 0), lines: r.lines.map((l) => `${l.qty} x ${l.name}`) };
    }),
  };
}

export type GuestResult = { ok: true } | { ok: false; status: number; error: string };
const no = (error: string, status = 409): GuestResult => ({ ok: false, status, error });

export async function guestOrder(tableNo: number, phone: string, lines: unknown): Promise<GuestResult> {
  const d = await shopDB(true);
  if (!d) return no("Ordering is not available right now. Please call a waiter.", 503);
  const { table, session } = find(d, tableNo);
  if (!table || !session) return no("This table has no game running. Please ask a staff member.");
  const mine = (d.requests ?? []).filter((r) => r.sessionId === session.id);
  const own = mine.filter((r) => r.phone === phone);
  if (own.filter((r) => r.status === "rejected").length >= GUEST_LIMITS.rejects) return no("Please order with a staff member.");
  if (own.some((r) => Date.now() - r.at < GUEST_LIMITS.gapMs)) return no("Please wait a few seconds before ordering again.", 429);
  if (own.some((r) => r.status === "waiting")) return no("Your last order is still waiting for the waiter.");
  if (mine.filter((r) => r.status === "waiting").length >= GUEST_LIMITS.waitingPerTable) return no("This table has orders waiting. Please call a waiter.");

  if (!Array.isArray(lines) || !lines.length || lines.length > GUEST_LIMITS.lines) return no("Your order is empty or too long.", 400);
  const clean: GuestRequest["lines"] = [];
  for (const l of lines as { menuId?: unknown; qty?: unknown; note?: unknown }[]) {
    const item = d.menu.find((m) => m.id === l?.menuId && m.active);
    const qty = Number(l?.qty);
    if (!item || !Number.isInteger(qty) || qty < 1 || qty > GUEST_LIMITS.qty) return no("Something in your order is no longer on the menu.", 400);
    if (item.soldOut || (item.stock !== undefined && item.stock < qty)) return no(`${item.name} has run out. Please change your order.`);
    const note = typeof l.note === "string" ? l.note.trim().slice(0, GUEST_LIMITS.note) : "";
    clean.push({ menuId: item.id, name: item.name, price: item.price, qty, ...(note ? { note } : {}) });
  }
  const r: GuestRequest = { id: "g" + crypto.randomBytes(8).toString("hex"), at: Date.now(), tableId: table.id, sessionId: session.id, phone, lines: clean, status: "waiting" };
  await write([{ c: "requests", id: r.id, v: r as unknown as Record<string, unknown> }]);
  return { ok: true };
}

export async function guestCall(tableNo: number, kind: CallKind): Promise<GuestResult> {
  const d = await shopDB(true);
  if (!d) return no("Calls are not available right now.", 503);
  const { table, session } = find(d, tableNo);
  if (!table || !session) return no("This table has no game running. Please ask a staff member.");
  const last = table.calls?.[kind];
  if ((last && !last.doneAt) || callWait(last, Date.now()) > 0) return { ok: true }; // already on the way
  await write([{ c: "tables", id: table.id, v: { ...table, calls: { ...table.calls, [kind]: { at: Date.now() } } } as unknown as Record<string, unknown> }]);
  return { ok: true };
}
