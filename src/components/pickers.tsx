"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, CircleAlert, Clock } from "lucide-react";
import { cx, inputCls } from "./ui";

/* Date, time and warning controls drawn by the app, so they look the same on every browser and tablet. */

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromKey = (k: string) => new Date(k + "T00:00");

export const fmt12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h)) return hhmm;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

function Popover({ open, onClose, trigger, children }: { open: boolean; onClose: () => void; trigger: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open, onClose]);
  return (
    <div ref={ref} className="relative">
      {trigger}
      {open && <div className="absolute left-0 right-0 top-full z-40 mt-2 min-w-[17rem] rounded-2xl border border-amber/30 bg-surface p-3 shadow-[0_20px_50px_rgba(0,0,0,.6)]">{children}</div>}
    </div>
  );
}

export function DatePicker({ value, min, onChange }: { value: string; min?: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => fromKey(value));
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(first.getDay()).fill(0), ...Array.from({ length: days }, (_, i) => i + 1)] as number[];
  const step = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      trigger={
        <button type="button" onClick={() => { setMonth(fromKey(value)); setOpen((o) => !o); }} aria-expanded={open} className={cx(inputCls, "flex items-center justify-between gap-2 text-left font-semibold", open && "border-amber")}>
          {fromKey(value).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })}
          <CalendarDays size={17} className="shrink-0 text-amber" />
        </button>
      }
    >
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => step(-1)} className="grid h-10 w-10 place-items-center rounded-xl bg-surface2 hover:bg-line"><ChevronLeft size={17} /></button>
        <div className="font-display font-black">{month.toLocaleDateString("en-PH", { month: "long", year: "numeric" })}</div>
        <button type="button" aria-label="Next month" onClick={() => step(1)} className="grid h-10 w-10 place-items-center rounded-xl bg-surface2 hover:bg-line"><ChevronRight size={17} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((w) => <div key={w} className="py-1 text-[11px] font-bold text-mute">{w}</div>)}
        {cells.map((n, i) => {
          if (!n) return <span key={i} />;
          const k = key(new Date(month.getFullYear(), month.getMonth(), n));
          const off = !!min && k < min;
          return (
            <button key={i} type="button" disabled={off} onClick={() => { onChange(k); setOpen(false); }} className={cx("num grid h-10 place-items-center rounded-xl text-sm font-bold transition disabled:opacity-25", k === value ? "bg-amber text-night" : k === key(new Date()) ? "border border-amber/60" : "hover:bg-surface2")}>{n}</button>
          );
        })}
      </div>
    </Popover>
  );
}

export function TimePicker({ value, onChange, invalid }: { value: string; onChange: (v: string) => void; invalid?: boolean }) {
  const [open, setOpen] = useState(false);
  const [h, m] = value ? value.split(":").map(Number) : [19, 0];
  const pm = h >= 12;
  const hour12 = h % 12 || 12;
  const set = (h12: number, min: number, isPm: boolean) => onChange(`${String((h12 % 12) + (isPm ? 12 : 0)).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  const cell = (on: boolean) => cx("num grid min-h-10 place-items-center rounded-xl text-sm font-bold transition", on ? "bg-amber text-night" : "bg-night hover:bg-surface2");
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      trigger={
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cx(inputCls, "flex items-center justify-between gap-2 text-left font-semibold", open && "border-amber", invalid && "border-danger")}>
          <span className={value ? "num" : "text-mute"}>{value ? fmt12(value) : "Choose a time"}</span>
          <Clock size={17} className="shrink-0 text-amber" />
        </button>
      }
    >
      <div className="mb-1 text-[11px] font-bold uppercase tracking-[.14em] text-mute">Hour</div>
      <div className="grid grid-cols-6 gap-1.5">{[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((x) => <button key={x} type="button" onClick={() => set(x, value ? m : 0, value ? pm : true)} className={cell(!!value && x === hour12)}>{x}</button>)}</div>
      <div className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-[.14em] text-mute">Minutes</div>
      <div className="grid grid-cols-4 gap-1.5">{[0, 15, 30, 45].map((x) => <button key={x} type="button" onClick={() => set(hour12, x, value ? pm : true)} className={cell(!!value && x === m)}>:{String(x).padStart(2, "0")}</button>)}</div>
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        <button type="button" onClick={() => set(hour12, value ? m : 0, false)} className={cell(!!value && !pm)}>AM</button>
        <button type="button" onClick={() => set(hour12, value ? m : 0, true)} className={cell(!!value && pm)}>PM</button>
      </div>
      <button type="button" onClick={() => setOpen(false)} className="mt-3 min-h-10 w-full rounded-xl bg-surface2 text-sm font-bold hover:bg-line">Done</button>
    </Popover>
  );
}

/** The warning under a field, instead of the browser's own bubble. */
export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-danger"><CircleAlert size={15} className="shrink-0" />{children}</p>;
}
