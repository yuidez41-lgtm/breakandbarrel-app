"use client";
import { useSyncExternalStore } from "react";
import { applyOps, type Op } from "./sync";
import { applyRemote, getDB, replaceDB, setOpsHandler } from "./store";
import { setClockOffset } from "./clock";
import { alertsOn } from "./alerts";
import type { DB } from "./types";

const OUTBOX = "bb-outbox-v2";
const KEY = "bb-sync-key";
const LINKED = "bb-linked"; // this device has received the shared data at least once
const POLL = !!process.env.NEXT_PUBLIC_SYNC_POLL; // cloud store: ask for changes instead of a live stream
const cid = Math.random().toString(36).slice(2, 10);

export interface SyncStatus { state: "off" | "connecting" | "online" | "offline" | "locked"; pending: number; lastSync: number } // locked = missing or wrong sync key
let status: SyncStatus = { state: "connecting", pending: 0, lastSync: 0 };
const subs = new Set<() => void>();
const setStatus = (p: Partial<SyncStatus>) => { status = { ...status, ...p }; subs.forEach((f) => f()); };
export const useSyncStatus = () =>
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => status, () => status);

export const getSyncKey = () => (typeof localStorage !== "undefined" ? localStorage.getItem(KEY) ?? "" : "");
/** A key handed out by signing in, as opposed to the owner's sync key. */
export const isDeviceToken = (k: string) => k.startsWith("d1.");

/** Resolves once `done` is true for the sync state, or after `ms`. */
export function waitForSync(done: (s: SyncStatus["state"]) => boolean, ms = 12000): Promise<SyncStatus["state"]> {
  return new Promise((resolve) => {
    const finish = () => { clearTimeout(timeout); subs.delete(check); resolve(status.state); };
    const check = () => { if (done(status.state)) finish(); };
    const timeout = setTimeout(finish, ms);
    subs.add(check);
    check();
  });
}

/** Signs this device in: the server checks the account and hands back a key for this device. */
export async function pairDevice(username: string, password: string, code = "", human = ""): Promise<string | null | { needCode: true; error: string }> {
  try {
    const r = await fetch("/api/sync/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password, code, human }) });
    const body = (await r.json()) as { token?: string; error?: string; needCode?: boolean };
    if (body.needCode) return { needCode: true, error: code ? body.error ?? "" : "" };
    if (!r.ok || !body.token) return body.error ?? "Could not connect this device.";
    setSyncKey(body.token);
    const state = await waitForSync((s) => s === "online" || s === "locked");
    return state === "online" ? null : "Signed in, but the data did not arrive yet. Check the internet and try again.";
  } catch {
    return "No connection to the server. Check the internet and try again.";
  }
}

export function setSyncKey(k: string) {
  localStorage.setItem(KEY, k.trim());
  restart();
}

let outbox: Op[] = [];
const persist = () => { try { localStorage.setItem(OUTBOX, JSON.stringify(outbox)); } catch {} setStatus({ pending: outbox.length }); };
const headers = () => ({ "content-type": "application/json", "x-bb-key": getSyncKey() });

const fail = (e: unknown) => setStatus({ state: (e as Error).message === "401" ? "locked" : "offline" });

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
  } catch (e) {
    flushing = false;
    fail(e);
    clearTimeout(retry);
    retry = setTimeout(() => void flush(), 5000);
    return false;
  }
}

async function handshake() {
  // a device joining the cloud for the first time takes the shared data as it is
  if (POLL && !localStorage.getItem(LINKED)) { outbox = []; persist(); }
  else if (!(await flush())) return;
  try {
    const t0 = Date.now();
    const r = await fetch("/api/sync/snapshot", { headers: headers(), cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const { db, time, seq: at } = (await r.json()) as { db: DB | null; time: number; seq: number };
    seq = at;
    setClockOffset(time - (t0 + Date.now()) / 2);
    if (!db) {
      outbox.push({ c: "reset", v: getDB() }); // server is empty: this device seeds it
      persist();
      await flush();
    } else {
      // server copy + anything still unsent from this device
      replaceDB(outbox.length ? applyOps(structuredClone(db), outbox) : db);
    }
    localStorage.setItem(LINKED, "1");
    setStatus({ state: "online", lastSync: Date.now() });
    synced = true;
  } catch (e) {
    fail(e);
  }
}

let es: EventSource | null = null;
let started = false;

/* ---------- cloud: poll for changes ---------- */
let seq = 0;
let synced = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let busyUntil = 0;
let round = 0;
const touch = () => { busyUntil = Date.now() + 120_000; };

async function poll() {
  clearTimeout(timer);
  const mine = ++round;
  // staff phones with alerts on keep listening in the background, so a call still reaches them
  if (!document.hidden || alertsOn()) {
    if (!synced) await handshake();
    else if (await flush()) {
      try {
        const r = await fetch(`/api/sync/changes?since=${seq}`, { headers: headers(), cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const m = (await r.json()) as { seq: number; ops: Op[]; resync?: boolean };
        if (m.resync) synced = false;
        else {
          seq = m.seq;
          // every change in server order (our own too), then whatever is still unsent on top
          if (m.ops.length) { applyRemote([...m.ops, ...outbox]); touch(); }
          setStatus({ state: "online", lastSync: Date.now() });
        }
      } catch (e) { fail(e); }
    }
  }
  // quick while the shop is busy, slower when nothing happens, to stay inside free hosting limits
  if (mine === round) timer = setTimeout(() => void poll(), !synced ? 5000 : document.hidden ? 10000 : Date.now() < busyUntil ? 3000 : 8000);
}

function connect() {
  es?.close();
  setStatus({ state: "connecting" });
  if (POLL) { synced = false; void poll(); return; }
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
  es.onerror = () => {
    if (es?.readyState !== EventSource.CLOSED) return setStatus({ state: "offline" }); // the browser retries automatically
    // the server refused the stream: either this device is not connected yet, or the server is restarting
    const mine = es;
    void handshake().then(() => setTimeout(() => { if (es === mine && status.state !== "locked") connect(); }, 5000));
  };
}

export function restart() { if (started) connect(); }

export function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  if (process.env.NEXT_PUBLIC_LOCAL_ONLY) { setStatus({ state: "off", pending: 0 }); return; } // data stays in this browser
  const pair = window.location.hash.match(/^#key=(.+)$/);
  if (pair) {
    try { localStorage.setItem(KEY, decodeURIComponent(pair[1])); } catch {}
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  try { outbox = JSON.parse(localStorage.getItem(OUTBOX) ?? "[]"); } catch { outbox = []; }
  setStatus({ pending: outbox.length });
  setOpsHandler((ops) => { outbox.push(...ops); persist(); touch(); void flush(); });
  window.addEventListener("online", () => { if (POLL) connect(); else void handshake(); });
  if (POLL) {
    touch();
    window.addEventListener("pointerdown", touch);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { touch(); void poll(); } });
  }
  connect();
}
