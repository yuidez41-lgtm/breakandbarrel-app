import fs from "node:fs";
import path from "node:path";
import type { DB } from "@/lib/types";
import { applyOps, type Op } from "@/lib/sync";
import { migrate } from "@/lib/migrate";
import { cloudMode } from "./cloud";

/**
 * Authoritative copy of the shop's data, held in the Node process and persisted to a JSON file.
 * One process serves every device (cashier PC, phones, TV). Swap `persist`/`load` for MongoDB later.
 */
interface Srv {
  db: DB | null;
  subs: Set<(msg: string) => void>;
  timer?: ReturnType<typeof setTimeout>;
  file: string;
}

const g = globalThis as unknown as { __bb?: Srv };

function init(): Srv {
  const dir = process.env.BB_DATA_DIR || path.join(process.cwd(), "data");
  const file = path.join(dir, "db.json");
  let db: DB | null = null;
  try {
    db = JSON.parse(fs.readFileSync(file, "utf8")) as DB;
  } catch {}
  return { db, subs: new Set(), file };
}

export const srv = (): Srv => {
  const s = (g.__bb ??= init());
  if (s.db) migrate(s.db);
  return s;
};

function persist(s: Srv) {
  if (s.timer) return;
  s.timer = setTimeout(() => {
    s.timer = undefined;
    try {
      fs.mkdirSync(path.dirname(s.file), { recursive: true });
      const tmp = s.file + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(s.db));
      fs.renameSync(tmp, s.file); // atomic: a power cut never leaves a half-written file
    } catch (e) {
      console.error("persist failed", e);
    }
  }, 300);
}

export function authorized(req: Request): boolean {
  const key = process.env.BB_SYNC_KEY;
  // on the internet the data (sales, staff PINs) is never served without a key
  if (cloudMode()) { if (!key) return false; }
  else if (process.env.VERCEL) return false; // no store connected: serverless cannot hold the data
  else if (!key) return true;
  const url = new URL(req.url);
  return req.headers.get("x-bb-key") === key || url.searchParams.get("k") === key;
}

export function pushOps(cid: string, ops: Op[]) {
  const s = srv();
  const accepted: Op[] = [];
  for (const op of ops) {
    if (op.c === "reset") s.db = structuredClone(op.v);
    else if (!s.db) continue;
    else s.db = applyOps(s.db, [op]);
    accepted.push(op);
  }
  if (accepted.length) {
    persist(s);
    const msg = JSON.stringify({ cid, ops: accepted });
    for (const f of s.subs) f(msg);
  }
}
