/**
 * Pure sync logic shared by the browser and the server.
 * Changes travel as small per-record "ops" (upsert / delete), so two devices editing
 * different tables, orders or items never overwrite each other. Ops are idempotent,
 * which makes replaying them after an offline period safe.
 */
import type { DB, OrderItem, Settings } from "./types";

export const COLLS = [
  "staff", "ratePlans", "tables", "sessions", "tabs", "orders", "menu", "bills", "shifts", "reservations", "audit", "ingredients", "stockMoves", "requests",
] as const;
export const AUDIT_KEEP = 2000; // entries in the activity log
export type Coll = (typeof COLLS)[number];

export type Op =
  | { c: "reset"; v: DB }
  | { c: "settings"; v: Partial<Settings> }
  | { c: "item"; oid: string; id: string; v: OrderItem | null }
  | { c: Coll; id: string; v: Record<string, unknown> | null };

type Rec = { id: string } & Record<string, unknown>;

const FRONT: Coll[] = ["bills", "audit", "shifts"]; // newest first

export function diffDB(prev: DB, next: DB): Op[] {
  const ops: Op[] = [];
  const sp: Record<string, unknown> = {};
  for (const k of Object.keys(next.settings) as (keyof Settings)[]) {
    if (JSON.stringify(prev.settings[k]) !== JSON.stringify(next.settings[k])) sp[k] = next.settings[k];
  }
  if (Object.keys(sp).length) ops.push({ c: "settings", v: sp as Partial<Settings> });

  for (const c of COLLS) {
    const a = new Map((prev[c] as unknown as Rec[]).map((r) => [r.id, r]));
    const b = new Map((next[c] as unknown as Rec[]).map((r) => [r.id, r]));
    for (const [id, r] of b) {
      const old = a.get(id);
      if (c === "orders") {
        const { items, ...meta } = r as unknown as { items: OrderItem[] } & Rec;
        const oldItems = new Map(((old as unknown as { items: OrderItem[] })?.items ?? []).map((i) => [i.id, i]));
        const { items: _drop, ...oldMeta } = (old ?? {}) as unknown as { items?: OrderItem[] } & Rec;
        void _drop;
        if (!old || JSON.stringify(oldMeta) !== JSON.stringify(meta)) ops.push({ c, id, v: meta });
        for (const it of items) {
          const o = oldItems.get(it.id);
          if (!o || JSON.stringify(o) !== JSON.stringify(it)) ops.push({ c: "item", oid: id, id: it.id, v: it });
        }
        for (const [iid] of oldItems) if (!items.some((i) => i.id === iid)) ops.push({ c: "item", oid: id, id: iid, v: null });
      } else if (!old || JSON.stringify(old) !== JSON.stringify(r)) {
        ops.push({ c, id, v: r });
      }
    }
    if (c !== "audit") for (const id of a.keys()) if (!b.has(id)) ops.push({ c, id, v: null });
  }
  return ops;
}

/** Applies ops in place and returns the db (a "reset" op returns a fresh copy). */
export function applyOps(db: DB, ops: Op[]): DB {
  const touched = new Set<Coll>();
  for (const op of ops) {
    if (op.c === "reset") {
      db = structuredClone(op.v);
      continue;
    }
    if (op.c === "settings") {
      const p = { ...op.v } as Record<string, unknown>;
      if (typeof p.nextBillNo === "number") p.nextBillNo = Math.max(db.settings.nextBillNo, p.nextBillNo as number);
      Object.assign(db.settings, p);
      continue;
    }
    if (op.c === "item") {
      const o = db.orders.find((x) => x.id === op.oid);
      if (!o) continue;
      const i = o.items.findIndex((x) => x.id === op.id);
      if (op.v === null) {
        if (i >= 0) o.items.splice(i, 1);
      } else if (i >= 0) o.items[i] = op.v;
      else o.items.push(op.v);
      continue;
    }
    const list = ((db as unknown as Record<string, Rec[]>)[op.c] ??= []); // data saved before this list existed
    const i = list.findIndex((x) => x.id === op.id);
    if (op.v === null) {
      if (i >= 0) list.splice(i, 1);
    } else if (op.c === "orders") {
      if (i >= 0) Object.assign(list[i], op.v);
      else list.push({ ...(op.v as Rec), items: [] });
    } else if (i >= 0) list[i] = op.v as Rec;
    else if (FRONT.includes(op.c)) list.unshift(op.v as Rec);
    else list.push(op.v as Rec);
    touched.add(op.c);
  }
  if (touched.has("bills")) db.bills.sort((a, b) => b.at - a.at);
  if (touched.has("audit")) { db.audit.sort((a, b) => b.at - a.at); db.audit = db.audit.slice(0, AUDIT_KEEP); }
  if (touched.has("shifts")) db.shifts.sort((a, b) => b.openedAt - a.openedAt);
  if (touched.has("tables")) db.tables.sort((a, b) => a.number - b.number);
  return db;
}
