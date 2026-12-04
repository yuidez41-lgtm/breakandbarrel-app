"use client";
import { useEffect, useRef, useState } from "react";
import { ClipboardList, Lock, UtensilsCrossed } from "lucide-react";
import StationBoard from "@/components/StationBoard";
import MenuEditor from "@/components/MenuEditor";
import { Logo } from "@/components/Logo";
import { SyncBadge } from "@/components/SyncRunner";
import { cx, Modal, PinPad } from "@/components/ui";
import { getDB } from "@/lib/store";

const UNLOCK_MS = 5 * 60_000;

/**
 * Full screen for the tablet in the kitchen (add ?station=bar for the drinks counter).
 * Orders and "sold out" need no sign-in; adding or changing items asks for a kitchen or manager PIN.
 */
export default function KitchenPage() {
  const [start, setStart] = useState<"kitchen" | "bar" | null>(null);
  const [view, setView] = useState<"orders" | "menu">("orders");
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [error, setError] = useState("");
  const until = useRef(0);
  useEffect(() => setStart(new URLSearchParams(window.location.search).get("station") === "bar" ? "bar" : "kitchen"), []);

  const guard = (run: () => void) => {
    if (Date.now() < until.current) run();
    else { setError(""); setPending(() => run); }
  };
  const check = (pin: string) => {
    const ok = getDB().staff.some((s) => s.pin === pin && (s.role === "kitchen" || s.role === "manager" || s.role === "owner"));
    if (!ok) return setError("Wrong PIN");
    until.current = Date.now() + UNLOCK_MS;
    const run = pending;
    setPending(null);
    run?.();
  };

  return (
    <main className="min-h-dvh p-4 lg:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Logo className="h-14" />
        <div className="flex gap-1 rounded-2xl bg-surface p-1">
          {([["orders", "Orders", ClipboardList], ["menu", "Menu and sold out", UtensilsCrossed]] as const).map(([id, label, Ic]) => (
            <button key={id} onClick={() => setView(id)} className={cx("flex min-h-12 items-center gap-2 rounded-xl px-5 font-bold transition", view === id ? "bg-amber text-night" : "text-mute hover:text-ink")}><Ic size={19} />{label}</button>
          ))}
        </div>
        <SyncBadge />
      </header>
      {view === "orders" && start && <StationBoard start={start} />}
      {view === "menu" && (
        <>
          <p className="mb-4 flex items-center gap-2 text-sm text-mute"><Lock size={14} />Tap &quot;Sold out&quot; any time. Adding or editing items asks for a PIN.</p>
          <MenuEditor guard={guard} />
        </>
      )}
      {pending && (
        <Modal title="Staff PIN" onClose={() => setPending(null)}>
          <PinPad label="Kitchen or manager PIN" error={error} onSubmit={check} />
        </Modal>
      )}
    </main>
  );
}
