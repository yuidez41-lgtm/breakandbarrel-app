"use client";
import { useState } from "react";
import { Eye, EyeOff, KeyRound, Wifi } from "lucide-react";
import { loginUser } from "@/lib/store";
import { pairDevice, setSyncKey, useSyncStatus, waitForSync } from "@/lib/syncClient";
import { Btn, cx, inputCls, useNow } from "./ui";
import { LogoNeon } from "./Logo";
import PoolTable from "./PoolTable";
import { FieldError } from "./pickers";
import { only } from "@/lib/input";
import HumanCheck from "./HumanCheck";

const WAIT_MS = 30_000; // after five wrong tries

export default function Login({ onDone }: { onDone: () => void }) {
  const sync = useSyncStatus();
  const now = useNow(1000);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const [until, setUntil] = useState(0);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");
  const [human, setHuman] = useState("");
  const [round, setRound] = useState(0); // each check works once, so a new one is made after every try
  const wait = Math.max(0, Math.ceil((until - now) / 1000));
  const locked = sync.state === "locked";

  const refuse = (message: string) => {
    setPassword("");
    if (tries + 1 >= 5) { setUntil(Date.now() + WAIT_MS); setTries(0); setError("Too many wrong tries."); }
    else { setTries(tries + 1); setError(message); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (wait || busy) return;
    if (!username.trim() || !password) { setError("Type your username and password."); return; }
    setBusy(true);
    try {
      // a device that is not connected yet asks the server, which checks the account and connects it
      const state = await waitForSync((s) => s !== "connecting", 8000);
      if (state === "locked") {
        const problem = await pairDevice(username, password, code, human);
        setHuman("");
        setRound((n) => n + 1);
        if (problem && typeof problem === "object") { setNeedCode(true); setCode(""); setError(problem.error); return; }
        if (problem) { refuse(problem); return; }
      }
      if (loginUser(username, password)) onDone();
      else refuse("That username and password do not match.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      <section className="relative hidden flex-col items-center justify-center gap-8 overflow-hidden border-r border-line bg-[radial-gradient(ellipse_at_50%_35%,rgba(245,165,36,.22),transparent_60%),linear-gradient(180deg,#17120c,#0e0e0f)] p-10 lg:flex">
        <div className="w-full max-w-xl"><LogoNeon /></div>
        <PoolTable n={1} state="available" className="w-full max-w-xl drop-shadow-[0_30px_40px_rgba(0,0,0,.7)]" />
        <div className="text-center">
          <div className="num font-display text-5xl font-black">{new Date(now).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}</div>
          <div className="mt-1 text-mute">{new Date(now).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" })}</div>
        </div>
      </section>

      <section className="flex items-center justify-center bg-[radial-gradient(ellipse_at_top,rgba(245,165,36,.1),transparent_55%)] p-5 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="mx-auto mb-8 max-w-[17rem] lg:hidden"><LogoNeon /></div>
          <h1 className="text-center font-display text-2xl font-black tracking-tight lg:text-left lg:text-3xl">Staff sign in</h1>

          <form noValidate onSubmit={submit} className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-[.14em] text-mute">Username</span>
              <span className="relative block">
                <input className={cx(inputCls, "min-h-14 px-4 text-lg")} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => { setUsername(e.target.value); setError(""); }} />
              </span>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-[.14em] text-mute">Password</span>
              <span className="relative block">
                <input className={cx(inputCls, "min-h-14 pl-4 pr-12 text-lg")} type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-mute hover:text-ink">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              </span>
            </label>
            {needCode && (
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold uppercase tracking-[.14em] text-mute">6-digit code</span>
                <input autoFocus className={cx(inputCls, "num min-h-14 px-4 text-center text-2xl tracking-[.4em]")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} onInput={only.whole} value={code} onChange={(e) => { setCode(e.target.value); setError(""); }} />
                <span className="mt-1.5 block text-xs text-mute">Open your authenticator app and type the code for Break &amp; Barrel. Lost your phone? Ask the owner to reset it.</span>
              </label>
            )}
            {locked && <HumanCheck key={round} onToken={setHuman} />}
            <FieldError>{error ? (wait ? `${error} Try again in ${wait}s.` : error) : ""}</FieldError>
            <Btn v="primary" size="lg" type="submit" className="w-full" disabled={!!wait || busy}>{busy ? "Signing in..." : locked ? "Sign in and connect" : "Sign in"}</Btn>
          </form>

          {locked && (
            <div className="mt-6 rounded-2xl border border-amber/40 bg-amber/[.07] p-4">
              <div className="flex items-center gap-2 font-semibold"><Wifi size={17} className="text-amber" />New device</div>
              <p className="mt-1 text-xs text-mute">Staff: just sign in above with your password and this device connects. A PIN is not enough, so ask the owner for a password.</p>
              {setup ? (
                <form noValidate className="mt-3" onSubmit={(e) => { e.preventDefault(); if (key.trim()) setSyncKey(key.trim()); }}>
                  <p className="mb-2 text-xs text-mute">The <b className="text-ink">sync key</b> is the secret you made up and saved on the server under the name <b className="text-ink">BB_SYNC_KEY</b>. It is not your PIN or password. You type it only this once.</p>
                  <div className="flex gap-2">
                  <span className="relative flex-1"><KeyRound size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input autoFocus aria-label="Sync key" className={cx(inputCls, "pl-9")} type="password" value={key} onChange={(e) => setKey(e.target.value)} /></span>
                  <Btn type="submit">Connect</Btn>
                  </div>
                </form>
              ) : (
                <button type="button" className="mt-2 text-xs font-semibold text-amber underline" onClick={() => setSetup(true)}>I am the owner, setting up for the first time</button>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
