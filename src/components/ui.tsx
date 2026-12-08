"use client";
import { Delete, X } from "lucide-react";
import { nowMs } from "@/lib/clock";
import { useEffect, useState, type ReactNode, type ButtonHTMLAttributes } from "react";
import { verifyManagerPin, isManager } from "@/lib/store";
import type { Staff } from "@/lib/types";

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => nowMs());
  useEffect(() => {
    const t = setInterval(() => setNow(nowMs()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");
export { cx };

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { v?: "primary" | "ghost" | "danger" | "soft"; size?: "sm" | "md" | "lg" };
export function Btn({ v = "soft", size = "md", className, ...p }: BtnProps) {
  const base = "rounded-xl font-semibold transition active:scale-[.97] disabled:opacity-40 disabled:pointer-events-none select-none";
  const sizes = { sm: "px-3 py-2 text-sm min-h-10", md: "px-4 py-2.5 text-base min-h-12", lg: "px-5 py-3.5 text-lg min-h-14" };
  const vs = {
    primary: "bg-amber text-night hover:bg-[#ffb83d] shadow-[0_0_18px_rgba(245,165,36,.25)]",
    ghost: "border border-line text-ink hover:bg-surface2",
    danger: "bg-danger/90 text-white hover:bg-danger",
    soft: "bg-surface2 text-ink hover:bg-[#2c2c31]",
  };
  return <button {...p} className={cx(base, sizes[size], vs[v], className)} />;
}

export function Modal({ title, onClose, children, wide, side }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; side?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center md:data-[side=true]:items-stretch md:data-[side=true]:justify-end" data-side={side} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={cx(
          "flex max-h-[94dvh] w-full flex-col rounded-t-3xl border border-line bg-surface shadow-2xl sm:rounded-3xl",
          side ? "md:max-h-none md:w-[580px] md:rounded-none md:rounded-l-3xl slide-in" : wide ? "sm:max-w-4xl slide-up" : "sm:max-w-md slide-up"
        )}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-display text-lg font-extrabold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full bg-surface2 text-xl hover:bg-line"><X size={20} /></button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-mute">{label}</span>
      {children}
    </label>
  );
}
export const inputCls = "w-full rounded-xl border border-line bg-night px-3 py-3 text-base outline-none focus:border-amber min-h-12";

export function PinPad({ onSubmit, error, label }: { onSubmit: (pin: string) => void; error?: string; label: string }) {
  const [pin, setPin] = useState("");
  useEffect(() => {
    if (pin.length === 4) {
      onSubmit(pin);
      const t = setTimeout(() => setPin(""), 150);
      return () => clearTimeout(t);
    }
  }, [pin, onSubmit]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 4 ? p + e.key : p));
      if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return (
    <div className="mx-auto w-full max-w-xs">
      <p className="mb-3 text-center text-sm text-mute">{label}</p>
      <div className="mb-4 flex justify-center gap-3">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cx("h-4 w-4 rounded-full border border-amber", i < pin.length && "bg-amber")} />
        ))}
      </div>
      <p className="mb-2 h-5 text-center text-sm text-danger">{error}</p>
      <div className="grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k, i) =>
          k === "" ? <span key={i} /> : (
            <button
              key={i}
              onClick={() => setPin((p) => (k === "del" ? p.slice(0, -1) : p.length < 4 ? p + k : p))}
              className="h-16 rounded-2xl bg-surface2 text-2xl font-bold hover:bg-line active:scale-95"
            >
              {k === "del" ? <Delete size={24} className="mx-auto" /> : k}
            </button>
          )
        )}
      </div>
    </div>
  );
}

/** Runs `onOk` immediately if the current user is a manager, otherwise asks for a manager PIN. */
export function ManagerGate({ user, title, onOk, onClose }: { user: Staff | null; title: string; onOk: (manager: Staff) => void; onClose: () => void }) {
  const [err, setErr] = useState("");
  useEffect(() => {
    if (isManager(user)) onOk(user!);
  }, [user, onOk]);
  if (isManager(user)) return null;
  return (
    <Modal title={title} onClose={onClose}>
      <PinPad
        label="Manager PIN required"
        error={err}
        onSubmit={(p) => {
          const m = verifyManagerPin(p);
          if (m) onOk(m);
          else setErr("Wrong PIN");
        }}
      />
    </Modal>
  );
}

export function Toast({ msg }: { msg: string }) {
  if (!msg) return null;
  return <div className="fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-amber px-5 py-3 font-semibold text-night shadow-xl md:bottom-8">{msg}</div>;
}

export function beep(times = 2) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.15;
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.35);
      o.stop(ctx.currentTime + i * 0.35 + 0.2);
    }
  } catch {}
}

/* ---------- shared page building blocks ---------- */
export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
      <div>
        <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-mute max-sm:hidden">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, hint, action, children, className }: { title?: string; hint?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-2xl border border-line bg-surface p-3.5 sm:rounded-3xl sm:p-5", className)}>
      {(title || action) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-base font-extrabold">{title}</h2>}
            {hint && <p className="mt-0.5 text-xs text-mute">{hint}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="inline-flex gap-1 rounded-xl bg-surface p-1">
      {options.map((o) => (
        <button key={o.id} onClick={() => onChange(o.id)} className={cx("min-h-10 rounded-lg px-3.5 text-sm font-semibold transition", value === o.id ? "bg-amber text-night" : "text-mute hover:text-ink")}>{o.label}</button>
      ))}
    </div>
  );
}

export function Stat({ label, value, hint, accent, Icon }: { label: string; value: string; hint?: ReactNode; accent?: boolean; Icon?: React.ComponentType<{ size?: number; className?: string }> }) {
  return (
    <div className={cx("@container min-w-0 rounded-2xl border bg-surface p-3 sm:rounded-3xl sm:p-4", accent ? "border-amber/40 sm:glow" : "border-line")}>
      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-mute sm:tracking-[.14em]">{label}{Icon && <Icon size={16} className={cx("max-sm:hidden", accent && "text-amber")} />}</div>
      <div className={cx("num mt-1 whitespace-nowrap font-display text-[length:clamp(.875rem,13cqw,1.875rem)] font-black leading-tight tracking-tight sm:mt-2", accent && "text-amber")}>{value}</div>
      {hint && <div className="mt-1 text-xs text-mute">{hint}</div>}
    </div>
  );
}

export function Chip({ children, tone = "mute" }: { children: ReactNode; tone?: "amber" | "ok" | "danger" | "mute" | "violet" | "slate" }) {
  const t = { amber: "bg-amber/15 text-amber", ok: "bg-ok/15 text-ok", danger: "bg-danger/15 text-danger", mute: "bg-surface2 text-mute", violet: "bg-violet/15 text-violet", slate: "bg-slate/15 text-slate" }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold", t)}>{children}</span>;
}

export function Empty({ Icon, title, hint }: { Icon: React.ComponentType<{ size?: number; className?: string }>; title: string; hint?: string }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-line px-4 py-12 text-center">
      <Icon size={30} className="mb-2 text-mute" />
      <div className="font-display font-extrabold">{title}</div>
      {hint && <p className="mt-1 max-w-sm text-sm text-mute">{hint}</p>}
    </div>
  );
}

/** Downloads rows as a CSV file (opens fine in Excel). */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const blob = new Blob(["\ufeff" + rows.map((r) => r.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
