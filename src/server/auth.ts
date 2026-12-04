/**
 * Who may read and change the shop's data.
 *  - The owner's sync key (BB_SYNC_KEY) opens everything.
 *  - A staff member who signs in with a real password gets a device token. It is signed with the sync key,
 *    never reveals it, and stops working when that account's password changes or the account is deleted.
 */
import crypto from "node:crypto";
import type { Staff } from "@/lib/types";
import { MIN_PASSWORD, passwordMatches, usernameOf } from "@/lib/password";
import { cloudHit, cloudClear, cloudMode, cloudSnapshot, cloudStaff } from "./cloud";
import { databaseAllowed } from "./deploy";
import { srv } from "./state";

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const sign = (key: string, s: Staff) => crypto.createHmac("sha256", key).update(`${s.id}.${s.passHash}`).digest("base64url");

const cache = new Map<string, { s: Staff | undefined; at: number }>();
async function staffById(id: string, fresh = false): Promise<Staff | undefined> {
  const hit = cache.get(id);
  if (!fresh && hit && Date.now() - hit.at < 30_000) return hit.s;
  const s = cloudMode() ? await cloudStaff(id) : srv().db?.staff.find((x) => x.id === id);
  cache.set(id, { s, at: Date.now() });
  return s;
}

export async function authorized(req: Request): Promise<boolean> {
  const key = process.env.BB_SYNC_KEY?.trim(); // a pasted value may carry a stray space or line break
  // on the internet the data (sales, staff PINs) is never served without a key
  if (cloudMode()) { if (!key) return false; }
  else if (process.env.VERCEL) return false; // no store connected, or not the live main deployment
  else if (!key) return true;
  const given = (req.headers.get("x-bb-key") || new URL(req.url).searchParams.get("k") || "").trim();
  if (safeEqual(given, key)) return true;

  const [kind, id, sig] = given.split(".");
  if (kind !== "d1" || !id || !sig || !/^[\w-]{1,64}$/.test(id)) return false;
  const check = (s: Staff | undefined) => !!s?.passHash && safeEqual(sig, sign(key, s));
  // a mismatch is read again before refusing: the password may have just changed
  return check(await staffById(id)) || check(await staffById(id, true));
}

/* ---------- wrong tries ---------- */
const memory = new Map<string, { n: number; until: number }>();
async function hit(name: string, seconds: number): Promise<number> {
  if (cloudMode()) return cloudHit(name, seconds); // shared by every serverless copy
  const now = Date.now();
  const e = memory.get(name);
  const next = e && e.until > now ? { n: e.n + 1, until: e.until } : { n: 1, until: now + seconds * 1000 };
  memory.set(name, next);
  return next.n;
}
const clear = async (name: string) => (cloudMode() ? cloudClear(name) : void memory.delete(name));

export type PairResult = { ok: true; token: string } | { ok: false; status: number; error: string };

/** Exchanges a username and password for a device token. */
export async function pair(username: string, password: string, address: string): Promise<PairResult> {
  const key = process.env.BB_SYNC_KEY?.trim(); // a pasted value may carry a stray space or line break
  if (!key || !databaseAllowed() || (process.env.VERCEL && !cloudMode()))
    return { ok: false, status: 503, error: "This site is not set up for connecting devices yet." };
  const name = usernameOf({ name: username });
  const userKey = "user:" + name;
  if ((await hit("ip:" + address, 600)) > 30 || (await hit(userKey, 300)) > 5)
    return { ok: false, status: 429, error: "Too many tries. Wait five minutes, then try again." };

  const db = cloudMode() ? (await cloudSnapshot()).db : srv().db;
  const s = db?.staff.find((x) => usernameOf(x) === name);
  // only a real password may open the data from a new device: a 4-digit PIN is too easy to guess
  if (!s?.passHash || password.length < MIN_PASSWORD || !passwordMatches(s, password))
    return { ok: false, status: 401, error: `Wrong username or password. A new device needs a password of ${MIN_PASSWORD} characters or more, set by the owner.` };

  await clear(userKey);
  cache.set(s.id, { s, at: Date.now() });
  return { ok: true, token: `d1.${s.id}.${sign(key, s)}` };
}
