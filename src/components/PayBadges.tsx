"use client";
import { Banknote } from "lucide-react";
import type { PaymentOptions, Settings } from "@/lib/types";
import { cx } from "./ui";

export const CARD_BRANDS = [
  { id: "visa", label: "Visa" },
  { id: "mastercard", label: "Mastercard" },
  { id: "jcb", label: "JCB" },
  { id: "bancnet", label: "BancNet debit" },
] as const;

/** What the shop takes. Cash is always accepted; GCash on until switched off; cards only once switched on. */
export const paymentOptions = (s: Settings): PaymentOptions => ({ gcash: true, card: false, cards: ["visa", "mastercard"], ...s.payments });

const box = "inline-flex h-8 items-center justify-center gap-1 rounded-md bg-white px-2.5 text-[13px] font-black leading-none shadow-sm";

/** The familiar payment marks, drawn as small badges. */
export function Mark({ id, className }: { id: string; className?: string }) {
  if (id === "gcash")
    return (
      <span className={cx(box, "!gap-1.5 !bg-[#007dfe] text-white", className)}>
        <svg viewBox="0 0 27 24" className="h-[1.35em] w-auto" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden>
          <path d="M15.2 7.4A6.5 6.5 0 1 0 16.5 12H11" strokeWidth="3.2" strokeLinejoin="round" />
          <path d="M18.4 5.8a10 10 0 0 1 0 12.4M21.8 3a14.2 14.2 0 0 1 0 18" strokeWidth="2.1" />
        </svg>
        GCash
      </span>
    );
  if (id === "visa") return <span className={cx(box, "italic tracking-wide text-[#1a1f71]", className)}>VISA</span>;
  if (id === "mastercard")
    return (
      <span className={cx(box, "!px-2", className)} aria-label="Mastercard">
        <svg width="30" height="19" viewBox="0 0 30 19" aria-hidden><circle cx="10.5" cy="9.5" r="9" fill="#eb001b" /><circle cx="19.5" cy="9.5" r="9" fill="#f79e1b" /><path d="M15 1.7a9 9 0 0 1 0 15.6 9 9 0 0 1 0-15.6Z" fill="#ff5f00" /></svg>
      </span>
    );
  if (id === "jcb") return <span className={cx(box, "text-[#0b4ea2]", className)}>JCB</span>;
  if (id === "bancnet") return <span className={cx(box, "text-[#0a6b3d]", className)}>BancNet</span>;
  if (id === "card") return <span className={cx(box, "text-[#222]", className)}>Card</span>;
  return <span className={cx(box, "!gap-1.5 text-[#1c6b3a]", className)}><Banknote className="h-[1.3em] w-[1.3em]" />Cash</span>;
}

export function Accepted({ settings, className }: { settings: Settings; className?: string }) {
  const p = paymentOptions(settings);
  return (
    <div className={cx("flex flex-wrap items-center justify-center gap-2", className)}>
      <span className="text-[11px] font-bold uppercase tracking-[.14em] text-mute">We accept</span>
      <Mark id="cash" />
      {p.gcash && <Mark id="gcash" />}
      {p.card && p.cards.map((c) => <Mark key={c} id={c} />)}
    </div>
  );
}
