"use client";
import { useState } from "react";
import { Eye, EyeOff, KeyRound, Lock, LogIn, UserRound, Wifi } from "lucide-react";
import { loginUser } from "@/lib/store";
import { setSyncKey, useSyncStatus } from "@/lib/syncClient";
import { Btn, cx, inputCls, useNow } from "./ui";
import { LogoNeon } from "./Logo";
import PoolTable from "./PoolTable";
import { FieldError } from "./pickers";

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
  const wait = Math.max(0, Math.ceil((until - now) / 1000));
  const locked = sync.state === "locked";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (wait) return;
    if (!username.trim() || !password) { setError("Type your username and password."); return; }
    if (loginUser(username, password)) { onDone(); return; }
    setPassword("");
    if (tries + 1 >= 5) { setUntil(Date.now() + WAIT_MS); setTries(0); setError("Too many wrong tries."); }
    else { setTries(tries + 1); setError("That username and password do not match."); }
  };

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      <section className="relative hidden flex-col items-center justify-center gap-8 overflow-hidden border-r border-line bg-[radial-gradient(ellipse_at_50%_35%,rgba(245,165,36,.22),transparent_60%),linear-gradient(180deg,#17120c,#0e0e0f)] p-10 lg:flex">
        <div className="w-full max-w-xl"><LogoNeon className="shadow-[0_0_80px_rgba(245,165,36,.3)]" /></div>
        <PoolTable n={1} state="available" className="w-full max-w-xl drop-shadow-[0_30px_40px_rgba(0,0,0,.7)]" />
        <div className="text-center">
          <div className="num font-display text-5xl font-black">{new Date(now).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}</div>
          <div className="mt-1 text-mute">{new Date(now).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" })}</div>
        </div>
      </section>

      <section className="flex items-center justify-center bg-[radial-gradient(ellipse_at_top,rgba(245,165,36,.1),transparent_55%)] p-5 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="mb-6 lg:hidden"><LogoNeon className="shadow-[0_0_60px_rgba(245,165,36,.25)]" /></div>
          <h1 className="font-display text-3xl font-black tracking-tight">Staff sign in</h1>
          <p className="mt-1 text-sm text-mute">Use your own account, so every table and payment shows who did it.</p>

          <form noValidate onSubmit={submit} className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-[.14em] text-mute">Username</span>
              <span className="relative block">
                <UserRound size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
                <input className={cx(inputCls, "min-h-14 pl-12 text-lg")} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => { setUsername(e.target.value); setError(""); }} />
              </span>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-[.14em] text-mute">Password</span>
              <span className="relative block">
                <Lock size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
                <input className={cx(inputCls, "min-h-14 px-12 text-lg")} type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-mute hover:text-ink">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              </span>
            </label>
            <FieldError>{error ? (wait ? `${error} Try again in ${wait}s.` : error) : ""}</FieldError>
            <Btn v="primary" size="lg" type="submit" className="w-full" disabled={!!wait}><LogIn size={19} className="mr-2 inline -mt-0.5" />Sign in</Btn>
          </form>

          {locked && (
            <form noValidate className="mt-6 rounded-2xl border border-amber/40 bg-amber/[.07] p-4" onSubmit={(e) => { e.preventDefault(); if (key.trim()) setSyncKey(key.trim()); }}>
              <div className="flex items-center gap-2 font-semibold"><Wifi size={17} className="text-amber" />This device is not connected yet</div>
              <p className="mt-1 text-xs text-mute">Enter the shop&apos;s sync key once, so this device shows the same tables and staff accounts as the others. The owner has it.</p>
              <div className="mt-3 flex gap-2">
                <span className="relative flex-1"><KeyRound size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input aria-label="Sync key" className={cx(inputCls, "pl-9")} type="password" value={key} onChange={(e) => setKey(e.target.value)} /></span>
                <Btn type="submit">Connect</Btn>
              </div>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
