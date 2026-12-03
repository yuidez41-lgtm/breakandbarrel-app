"use client";
import { useSyncExternalStore } from "react";
import { applyOps, type Op } from "./sync";
import { applyRemote, getDB, replaceDB, setOpsHandler } from "./store";
import { setClockOffset } from "./clock";
import type { DB } from "./types";

const OUTBOX = "bb-outbox-v2";
const KEY = "bb-sync-key";
const cid = Math.random().toString(36).slice(2, 10);

export interface SyncStatus { state: "off" | "connecting" | "online" | "offline"; pending: number; lastSync: number }
let status: SyncStatus = { state: "connecting", pending: 0, lastSync: 0 };
const subs = new Set<() => void>();
const setStatus = (p: Partial<SyncStatus>) => { status = { ...status, ...p }; subs.forEach((f) => f()); };
export const useSyncStatus = () =>
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => status, () => status);

export const getSyncKey = () => (typeof localStorage !== "undefined" ? localStorage.getItem(KEY) ?? "" : "");
export function setSyncKey(k: string) {
  localStorage.setItem(KEY, k);
  restart();
}

let outbox: Op[] = [];
const persist = () => { try { localStorage.setItem(OUTBOX, JSON.stringify(outbox)); } catch {} setStatus({ pending: outbox.length }); };
const headers = () => ({ "content-type": "application/json", "x-bb-key": getSyncKey() });

let flushing = false;
let retry: ReturnType<typeof setTimeout> | undefined;
async function flush(): Promise<boolean> {
  if (flushing) return false;
  if (!outbox.length) return true;
  flushing = true;
  const n = outbox.length;
  try {
    const r = await fetch("/api/sync/push", { method: "POST", headers: headers(), body: JSON.stringify({ cid, ops: outbox.slice(0, n) }) });
    if (!r.ok) throw new Error(String(r.status));
    outbox.splice(0, n);
    persist();
    setStatus({ state: "online", lastSync: Date.now() });
    flushing = false;
    return outbox.length ? flush() : true;
  } catch {
    flushing = false;
    setStatus({ state: "offline" });
    clearTimeout(retry);
    retry = setTimeout(() => void flush(), 5000);
    return false;
  }
}

async function handshake() {
  if (!(await flush())) return;
  try {
    const t0 = Date.now();
    const r = await fetch("/api/sync/snapshot", { headers: headers(), cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const { db, time } = (await r.json()) as { db: DB | null; time: number };
    setClockOffset(time - (t0 + Date.now()) / 2);
    if (!db) {
      outbox.push({ c: "reset", v: getDB() }); // server is empty: this device seeds it
      persist();
      await flush();
    } else {
      // server copy + anything still unsent from this device
      replaceDB(outbox.length ? applyOps(structuredClone(db), outbox) : db);
    }
    setStatus({ state: "online", lastSync: Date.now() });
  } catch {
    setStatus({ state: "offline" });
  }
}

let es: EventSource | null = null;
let started = false;

function connect() {
  es?.close();
  setStatus({ state: "connecting" });
  es = new EventSource(`/api/sync/stream?cid=${cid}&k=${encodeURIComponent(getSyncKey())}`);
  es.onopen = () => void handshake();
  es.onmessage = (e) => {
    try {
      const m = JSON.parse(e.data) as { cid: string; ops: Op[] };
      if (m.cid === cid) return;
      applyRemote(m.ops);
      setStatus({ lastSync: Date.now() });
    } catch {}
  };
  es.onerror = () => setStatus({ state: "offline" }); // the browser retries automatically
}

export function restart() { if (started) connect(); }

export function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  if (process.env.NEXT_PUBLIC_LOCAL_ONLY) { setStatus({ state: "off", pending: 0 }); return; } // data stays in this browser
  try { outbox = JSON.parse(localStorage.getItem(OUTBOX) ?? "[]"); } catch { outbox = []; }
  setStatus({ pending: outbox.length });
  setOpsHandler((ops) => { outbox.push(...ops); persist(); void flush(); });
  window.addEventListener("online", () => { void handshake(); });
  connect();
}
