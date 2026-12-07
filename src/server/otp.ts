/**
 * Two-step sign-in codes (TOTP, RFC 6238), as shown by Google Authenticator and similar apps.
 * The secrets stay on the server, apart from the shop data, so they are never copied to any device.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cloudMode, cloudOtp, cloudOtpAll, cloudOtpSet } from "./cloud";

export interface OtpRecord { secret: string; on: boolean; last?: number }

const file = () => path.join(process.env.BB_DATA_DIR || path.join(process.cwd(), "data"), "otp.json");
const local = (): Record<string, OtpRecord> => {
  try { return JSON.parse(fs.readFileSync(file(), "utf8")); } catch { return {}; }
};

export const getOtp = async (id: string): Promise<OtpRecord | undefined> => (cloudMode() ? cloudOtp(id) : local()[id]);

export async function setOtp(id: string, rec: OtpRecord | null) {
  if (cloudMode()) return cloudOtpSet(id, rec);
  const all = local();
  if (rec) all[id] = rec;
  else delete all[id];
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(all));
}

/** ids of the accounts that have it switched on */
export const otpOn = async (): Promise<string[]> =>
  Object.entries(cloudMode() ? await cloudOtpAll() : local()).filter(([, r]) => r.on).map(([id]) => id);

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const newSecret = () => Array.from(crypto.randomBytes(32), (b) => ABC[b % 32]).join("");

const decode = (s: string) => {
  const bits = Array.from(s, (c) => ABC.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
};

export function codeAt(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", decode(secret)).update(counter).digest();
  const at = h[h.length - 1] & 15;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** The time step this code belongs to, or null. Allows a phone clock 30 seconds out; a used code never works twice. */
export function checkCode(rec: OtpRecord, code: string): number | null {
  const given = code.replace(/\D/g, "");
  if (given.length !== 6) return null;
  const now = Math.floor(Date.now() / 30_000);
  for (const step of [now, now - 1, now + 1])
    if (step > (rec.last ?? 0) && crypto.timingSafeEqual(Buffer.from(codeAt(rec.secret, step)), Buffer.from(given))) return step;
  return null;
}
