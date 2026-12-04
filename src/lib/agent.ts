"use client";
import { useSyncExternalStore } from "react";
import type { Bill, Settings } from "./types";
import { logoRaster, receiptBytes, toBase64 } from "./escpos";

/** Talks to the Barrel Agent .exe on the cashier PC (http://127.0.0.1:9147). Settings are per device. */
const KEY = "bb-agent-v1";

export interface AgentLocal {
  enabled: boolean;
  url: string;
  token: string;
  autoPrint: boolean;
  drawerOnCash: boolean;
  lights: boolean;
  cols: number;
}
const DEFAULT: AgentLocal = { enabled: false, url: "http://127.0.0.1:9147", token: "", autoPrint: true, drawerOnCash: true, lights: true, cols: 42 };

export interface AgentState { reachable: boolean; paired: boolean; printer: string; version: string; relays: number; error?: string }
const OFFLINE: AgentState = { reachable: false, paired: false, printer: "", version: "", relays: 0 };

let local: AgentLocal | null = null;
let state: AgentState = OFFLINE;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
let timer: ReturnType<typeof setInterval> | undefined;

export function getAgentLocal(): AgentLocal {
  if (local) return local;
  try { local = { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { local = { ...DEFAULT }; }
  return local!;
}
export function setAgentLocal(p: Partial<AgentLocal>) {
  local = { ...getAgentLocal(), ...p };
  try { localStorage.setItem(KEY, JSON.stringify(local)); } catch {}
  emit();
  void refreshAgent();
}

export async function agentCall<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T & { ok: boolean; error?: string }> {
  const c = getAgentLocal();
  try {
    const r = await fetch(c.url.replace(/\/$/, "") + path, {
      ...init,
      headers: { "content-type": "application/json", "x-agent-token": c.token, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(6000),
    });
    return (await r.json()) as T & { ok: boolean; error?: string };
  } catch {
    return { ok: false, error: "Agent not reachable. Is Barrel Agent running on this PC?" } as T & { ok: boolean; error?: string };
  }
}

export async function refreshAgent() {
  const c = getAgentLocal();
  if (!c.enabled) { state = OFFLINE; emit(); return; }
  const r = await agentCall<{ version: string; paired: boolean; printer: string; relays: number }>("/status");
  const next: AgentState = r.ok
    ? { reachable: true, paired: !!r.paired, printer: r.printer ?? "", version: r.version ?? "", relays: r.relays ?? 0 }
    : { ...OFFLINE, error: r.error };
  if (JSON.stringify(next) !== JSON.stringify(state)) { state = next; emit(); }
}

export function startAgentPolling() {
  if (timer || typeof window === "undefined") return;
  void refreshAgent();
  timer = setInterval(() => void refreshAgent(), 10000);
}

export function useAgent() {
  const s = useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => state, () => OFFLINE);
  const l = useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => getAgentLocal(), () => DEFAULT);
  return { state: s, local: l, ready: l.enabled && s.reachable && s.paired };
}

export const agentReady = () => getAgentLocal().enabled && state.reachable && state.paired;

/** Prints the bill through the agent. Returns false when the agent is not usable so the caller can fall back to the browser. */
export async function printBillViaAgent(bill: Bill, settings: Settings, withDrawer: boolean): Promise<boolean> {
  if (!agentReady() || !state.printer) return false;
  const c = getAgentLocal();
  const bytes = receiptBytes(bill, settings, c.cols, withDrawer, await logoRaster(c.cols));
  const r = await agentCall("/print", { method: "POST", body: JSON.stringify({ data: toBase64(bytes) }) });
  return r.ok;
}

export async function openDrawerViaAgent() {
  if (!agentReady()) return false;
  return (await agentCall("/drawer", { method: "POST", body: "{}" })).ok;
}

export async function setTableLight(tableNumber: number, on: boolean) {
  return (await agentCall("/relay", { method: "POST", body: JSON.stringify({ table: String(tableNumber), on }) })).ok;
}
