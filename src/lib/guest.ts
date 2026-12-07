/**
 * Ordering from a customer's own phone. A phone's first order at a table waits for a waiter to confirm it;
 * after that its orders go straight through until the table is paid (a new game has a new session id).
 */
import type { DB, GuestRequest } from "./types";

export const GUEST_LIMITS = { lines: 20, qty: 20, note: 80, waitingPerTable: 3, rejects: 2, gapMs: 20_000 };

export const trustedPhone = (d: DB, r: GuestRequest) =>
  d.requests.some((x) => x.sessionId === r.sessionId && x.phone === r.phone && x.status === "accepted" && x.by !== undefined);

const running = (d: DB, r: GuestRequest) => d.sessions.some((s) => s.id === r.sessionId && s.status === "active");

/** orders a waiter has to look at */
export const toConfirm = (d: DB) => d.requests.filter((r) => r.status === "waiting" && running(d, r) && !trustedPhone(d, r)).sort((a, b) => a.at - b.at);

/** orders from an already confirmed phone, which can go to the kitchen by themselves */
export const toPassOn = (d: DB) => d.requests.filter((r) => r.status === "waiting" && running(d, r) && trustedPhone(d, r));

/** what the customer's phone is allowed to know */
export interface GuestView {
  shop: string;
  table: string;
  open: boolean; // a game is running, so ordering and calls work
  menu?: { id: string; name: string; category: string; price: number; photo?: string; out: boolean }[];
  orders: { id: string; at: number; total: number; status: "waiting" | "rejected" | "preparing" | "ready" | "served"; lines: string[] }[];
}
