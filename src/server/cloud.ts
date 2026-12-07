/**
 * Shared data for serverless hosting (Vercel): kept in Upstash Redis over its REST API.
 * One hash holds every record, so two devices editing different things never overwrite each other.
 * A short log of changes lets devices fetch only what is new.
 */
import type { DB, OrderItem } from "@/lib/types";
import { AUDIT_KEEP, COLLS, applyOps, type Op } from "@/lib/sync";
import { migrate } from "@/lib/migrate";
import type { Staff } from "@/lib/types";
import { databaseAllowed } from "./deploy";

// the Vercel integration may put its own prefix in front of these names (e.g. STORAGE_KV_REST_API_URL)
const env = (...ends: string[]) => {
  for (const end of ends) {
    const name = process.env[end] ? end : Object.keys(process.env).find((k) => k.endsWith("_" + end) && process.env[k]);
    if (name) return process.env[name]!;
  }
  return "";
};
const url = () => env("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL").replace(/\/$/, "");
const token = () => env("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN");
export const cloudMode = () => databaseAllowed() && !!(url() && token());

const REC = "bb:rec", SEQ = "bb:seq", LOG = "bb:log";
const KEEP = 500; // changes kept for devices catching up; further behind than this means a full reload

type Cmd = (string | number)[];
async function tx(cmds: Cmd[]): Promise<unknown[]> {
  const r = await fetch(url() + "/multi-exec", {
    method: "POST", cache: "no-store",
    headers: { authorization: "Bearer " + token(), "content-type": "application/json" },
    body: JSON.stringify(cmds),
  });
  const body = (await r.json()) as { result?: unknown; error?: string }[] | { error?: string };
  if (!r.ok || !Array.isArray(body)) throw new Error("store: " + (Array.isArray(body) ? r.status : body.error));
  const bad = body.find((x) => x.error);
  if (bad) throw new Error("store: " + bad.error);
  return body.map((x) => x.result);
}

type Rec = Record<string, unknown>;

function fields(db: DB): string[] {
  const out: string[] = [];
  const put = (f: string, v: unknown) => out.push(f, JSON.stringify(v));
  for (const [k, v] of Object.entries(db.settings)) put("settings:" + k, v);
  for (const c of COLLS) {
    for (const r of db[c] as unknown as Rec[]) {
      if (c === "orders") {
        const { items, ...meta } = r as Rec & { items: OrderItem[] };
        put("orders:" + meta.id, meta);
        for (const it of items) put(`item:${meta.id}:${it.id}`, it);
      } else put(`${c}:${r.id}`, r);
    }
  }
  return out;
}

function assemble(flat: string[]): { db: DB | null; staleAudit: string[] } {
  if (!flat.length) return { db: null, staleAudit: [] };
  const db = { settings: {} } as unknown as DB;
  for (const c of COLLS) (db as unknown as Record<string, unknown[]>)[c] = [];
  const items: Op[] = [];
  const ops: Op[] = [];
  for (let i = 0; i < flat.length; i += 2) {
    const [kind, a, b] = flat[i].split(":");
    const v = JSON.parse(flat[i + 1]);
    if (kind === "settings") (db.settings as unknown as Rec)[a] = v;
    else if (kind === "item") items.push({ c: "item", oid: a, id: b, v });
    else ops.push({ c: kind, id: a, v } as Op);
  }
  // hash fields come back in no particular order
  const lists = db as unknown as Record<string, Rec[]>;
  for (const op of ops as { c: string; id: string; v: Rec }[]) lists[op.c].push(op.c === "orders" ? { ...op.v, items: [] } : op.v);
  applyOps(db, items);
  for (const o of db.orders) o.items.sort((x, y) => x.at - y.at);
  db.bills.sort((x, y) => y.at - x.at);
  db.shifts.sort((x, y) => y.openedAt - x.openedAt);
  db.audit.sort((x, y) => y.at - x.at);
  db.tables.sort((x, y) => x.number - y.number);
  db.sessions.sort((x, y) => x.startedAt - y.startedAt);
  db.tabs.sort((x, y) => x.createdAt - y.createdAt);
  db.menu.sort((x, y) => x.category.localeCompare(y.category) || x.name.localeCompare(y.name));
  db.staff.sort((x, y) => x.id.localeCompare(y.id));
  db.ratePlans.sort((x, y) => x.id.localeCompare(y.id));
  const staleAudit = db.audit.slice(AUDIT_KEEP).map((x) => "audit:" + x.id);
  db.audit = db.audit.slice(0, AUDIT_KEEP);
  return { db: migrate(db), staleAudit };
}

/** The change counter: a tiny read that says whether a copy is still current. */
export async function cloudSeq(): Promise<number> {
  const [s] = await tx([["GET", SEQ]]);
  return Number(s ?? 0);
}

export async function cloudSnapshot(): Promise<{ db: DB | null; seq: number }> {
  const [seq, flat] = await tx([["GET", SEQ], ["HGETALL", REC]]);
  const { db, staleAudit } = assemble((flat as string[]) ?? []);
  if (staleAudit.length) await tx([["HDEL", REC, ...staleAudit]]);
  return { db, seq: Number(seq ?? 0) };
}

export async function cloudPush(cid: string, ops: Op[]) {
  const [exists, billNo] = await tx([["EXISTS", REC], ["HGET", REC, "settings:nextBillNo"]]);
  let seeded = Number(exists) === 1;
  const cmds: Cmd[] = [];
  const logged: Op[] = [];
  let reset = false;
  for (const op of ops) {
    if (op.c === "reset") {
      cmds.push(["DEL", REC], ["HSET", REC, ...fields(op.v)]);
      seeded = reset = true;
      logged.length = 0;
      continue;
    }
    if (!seeded) continue;
    logged.push(op);
    if (op.c === "settings") {
      for (const [k, v] of Object.entries(op.v)) {
        const val = k === "nextBillNo" ? Math.max(Number(v), Number(JSON.parse((billNo as string) ?? "0"))) : v;
        cmds.push(["HSET", REC, "settings:" + k, JSON.stringify(val)]);
      }
      continue;
    }
    const field = op.c === "item" ? `item:${op.oid}:${op.id}` : `${op.c}:${op.id}`;
    cmds.push(op.v === null ? ["HDEL", REC, field] : ["HSET", REC, field, JSON.stringify(op.v)]);
  }
  if (!cmds.length) return;
  cmds.push(["INCR", SEQ], ["RPUSH", LOG, JSON.stringify({ cid, ops: logged, reset })], ["LTRIM", LOG, -KEEP, -1]);
  await tx(cmds);
  seen = null;
}

// many devices ask "anything new?" every few seconds; one answer covers them all
let seen: { seq: number; at: number } | null = null;

export async function cloudChanges(since: number): Promise<{ seq: number; ops: Op[]; resync?: boolean }> {
  if (!seen || Date.now() - seen.at > 2500) {
    const [s] = await tx([["GET", SEQ]]);
    seen = { seq: Number(s ?? 0), at: Date.now() };
  }
  if (seen.seq === since) return { seq: since, ops: [] };
  const behind = seen.seq - since;
  if (behind < 0 || behind > KEEP) {
    seen = null;
    return { seq: since, ops: [], resync: true };
  }
  const [s, raw] = await tx([["GET", SEQ], ["LRANGE", LOG, -Math.min(KEEP, behind + 25), -1]]);
  const seq = Number(s ?? 0);
  const list = (raw as string[]) ?? [];
  const n = seq - since;
  if (n > list.length) return { seq: since, ops: [], resync: true };
  const entries = list.slice(list.length - n).map((x) => JSON.parse(x) as { ops: Op[]; reset: boolean });
  if (entries.some((e) => e.reset)) return { seq: since, ops: [], resync: true };
  return { seq, ops: entries.flatMap((e) => e.ops) };
}

export async function cloudStaff(id: string): Promise<Staff | undefined> {
  const [raw] = await tx([["HGET", REC, "staff:" + id]]);
  return raw ? (JSON.parse(raw as string) as Staff) : undefined;
}

/** Counts a try under a name that forgets itself after `seconds`. */
export async function cloudHit(name: string, seconds: number): Promise<number> {
  const k = "bb:try:" + name;
  const [, n] = await tx([["SET", k, 0, "EX", seconds, "NX"], ["INCR", k]]);
  return Number(n);
}

export async function cloudClear(name: string) {
  await tx([["DEL", "bb:try:" + name]]);
}

/* ---------- two-step sign-in secrets: kept apart from the records devices download ---------- */
const OTP = "bb:otp";
export async function cloudOtp(id: string): Promise<{ secret: string; on: boolean; last?: number } | undefined> {
  const [raw] = await tx([["HGET", OTP, id]]);
  return raw ? JSON.parse(raw as string) : undefined;
}
export async function cloudOtpSet(id: string, rec: object | null) {
  await tx([rec ? ["HSET", OTP, id, JSON.stringify(rec)] : ["HDEL", OTP, id]]);
}
export async function cloudOtpAll(): Promise<Record<string, { secret: string; on: boolean }>> {
  const [flat] = await tx([["HGETALL", OTP]]);
  const list = (flat as string[]) ?? [];
  const out: Record<string, { secret: string; on: boolean }> = {};
  for (let i = 0; i < list.length; i += 2) out[list[i]] = JSON.parse(list[i + 1]);
  return out;
}
