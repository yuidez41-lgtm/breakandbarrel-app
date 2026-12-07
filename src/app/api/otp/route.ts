/** Switching two-step sign-in on and off. */
import { checkPassword, identify } from "@/server/auth";
import { addressOf } from "@/server/human";
import { checkCode, getOtp, newSecret, otpOn, setOtp } from "@/server/otp";

export const dynamic = "force-dynamic";
const headers = { "cache-control": "no-store" };
const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });

/** which accounts have it on (never the secrets) */
export async function GET(req: Request) {
  if (!(await identify(req))) return new Response("unauthorized", { status: 401 });
  return Response.json({ ids: await otpOn() }, { headers });
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const action = text(b?.action, 10);

  // lost phone: the owner switches it off for that account
  if (action === "reset") {
    const who = await identify(req);
    if (who?.role !== "key" && who?.role !== "owner") return fail("Only the owner can do this.", 403);
    await setOtp(text(b?.id, 64), null);
    return Response.json({ ok: true }, { headers });
  }

  // everything else is for your own account, so it asks for your password
  const address = addressOf(req);
  const a = await checkPassword(text(b?.username, 40), text(b?.password, 200), address);
  if (!a.ok) return fail(a.error, a.status);
  const rec = await getOtp(a.staff.id);

  if (action === "start") {
    if (rec?.on) return fail("It is already on for this account.", 409);
    const secret = newSecret();
    await setOtp(a.staff.id, { secret, on: false });
    const label = encodeURIComponent(`Break & Barrel:${a.staff.name}`);
    return Response.json({ secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent("Break & Barrel")}` }, { headers });
  }
  if (action === "confirm") {
    const step = rec ? checkCode(rec, text(b?.code, 12)) : null;
    if (!rec || step === null) return fail("That code is not right. Use the newest one.", 401);
    await setOtp(a.staff.id, { ...rec, on: true, last: step });
    return Response.json({ ok: true }, { headers });
  }
  return fail("Unknown request.");
}
