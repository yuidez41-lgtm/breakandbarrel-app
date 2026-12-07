/* eslint-disable @next/next/no-img-element */
"use client";
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { ShieldCheck } from "lucide-react";
import { logout, useDB } from "@/lib/store";
import { getSyncKey, isDeviceToken, setSyncKey } from "@/lib/syncClient";
import { usernameOf } from "@/lib/password";
import { only } from "@/lib/input";
import { useUser } from "@/lib/useUser";
import type { Staff } from "@/lib/types";
import { Btn, Card, Chip, cx, Field, inputCls } from "./ui";

/** Who connected this device; undefined when it uses the owner's sync key or the shop's own server. */
function useDeviceOwner() {
  const d = useDB();
  const key = getSyncKey();
  return isDeviceToken(key) ? d.staff.find((s) => s.id === key.split(".")[1]) : undefined;
}

/** The server refuses account changes from a device connected by ordinary staff, so say so up front. */
export function AccountGate({ children }: { children: React.ReactNode }) {
  const who = useDeviceOwner();
  if (!who || who.role === "owner" || who.role === "manager") return <>{children}</>;
  return (
    <Card title="This device cannot change accounts" hint={`It was connected with ${who.name}'s sign-in.`}>
      <p className="mb-3 text-sm text-mute">Connect it again with your own password, then you can manage staff here.</p>
      <Btn v="primary" onClick={() => { setSyncKey(""); logout(); }}>Connect as me</Btn>
    </Card>
  );
}

export function OwnerOnly({ children }: { children: React.ReactNode }) {
  const user = useUser();
  const who = useDeviceOwner();
  return user?.role === "owner" && (!who || who.role === "owner") ? <>{children}</> : null;
}

const headers = () => ({ "content-type": "application/json", "x-bb-key": getSyncKey() });

export function useTwoStep() {
  const [ids, setIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/otp", { headers: headers(), cache: "no-store" });
      if (r.ok) setIds(((await r.json()) as { ids: string[] }).ids);
    } catch {}
  }, []);
  useEffect(() => { void load(); }, [load]);
  const reset = async (id: string) => {
    setError("");
    const r = await fetch("/api/otp", { method: "POST", headers: headers(), body: JSON.stringify({ action: "reset", id }) }).catch(() => null);
    if (!r?.ok) setError("Could not turn it off. Check the internet and that this device was connected by the owner.");
    await load();
  };
  return { ids, error, reset, reload: load };
}

/** Each person switches on their own sign-in code: password, scan, type the code. */
export function MyTwoStep({ user }: { user: Staff }) {
  const { ids, reload } = useTwoStep();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const on = ids.includes(user.id);

  const call = async (action: "start" | "confirm") => {
    setBusy(true); setMessage("");
    try {
      const r = await fetch("/api/otp", { method: "POST", headers: headers(), body: JSON.stringify({ action, username: usernameOf(user), password, code }) });
      const out = (await r.json()) as { error?: string; uri?: string; secret?: string };
      if (!r.ok) return setMessage(out.error ?? "That did not work.");
      if (action === "start") setSetup({ qr: await QRCode.toDataURL(out.uri!, { width: 400, margin: 2 }), secret: out.secret! });
      else { setSetup(null); setPassword(""); setCode(""); await reload(); }
    } catch {
      setMessage("No connection. Two-step sign-in needs the internet to set up.");
    } finally { setBusy(false); }
  };

  return (
    <Card title="Two-step sign-in" hint="A new device then needs your password and a 6-digit code from your phone." action={<Chip tone={on ? "ok" : "mute"}><ShieldCheck size={13} />{on ? "On" : "Off"}</Chip>}>
      {on ? (
        <p className="text-sm text-mute">Your account is protected. If you lose your phone, the owner can turn this off in Settings, Staff.</p>
      ) : !user.passHash ? (
        <p className="text-sm text-amber">First ask the owner or manager to give you a password in Settings, Staff.</p>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void call(setup ? "confirm" : "start"); }}>
          {!setup ? (
            <>
              <p className="text-sm text-mute">Install Google Authenticator (or Microsoft Authenticator) on your phone, then type your password.</p>
              <Field label="Your password"><input className={inputCls} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
              <Btn v="primary" type="submit" disabled={busy || !password}>Set it up</Btn>
            </>
          ) : (
            <>
              <p className="text-sm text-mute">In the authenticator app tap +, scan this code, then type the 6 digits it shows.</p>
              <img src={setup.qr} alt="Two-step setup code" className="h-48 w-48 rounded-xl bg-white" />
              <p className="break-all text-xs text-mute">Same phone? Type this key into the app instead: <b className="text-ink">{setup.secret}</b></p>
              <input className={cx(inputCls, "num max-w-48 text-center text-xl tracking-[.3em]")} aria-label="6-digit code" inputMode="numeric" maxLength={6} onInput={only.whole} value={code} onChange={(e) => setCode(e.target.value)} />
              <Btn v="primary" type="submit" disabled={busy || code.length !== 6}>Turn it on</Btn>
            </>
          )}
          {message && <p role="alert" className="text-sm text-danger">{message}</p>}
        </form>
      )}
    </Card>
  );
}
