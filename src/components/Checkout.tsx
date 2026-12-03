"use client";
import { FEATURES } from "@/lib/features";
import { useState } from "react";
import { AlertCircle, Banknote, Check, ChevronDown, CreditCard, Minus, Plus, Printer, Smartphone, Users, Vault, X } from "lucide-react";
import { agentReady, getAgentLocal, openDrawerViaAgent, printBillViaAgent } from "@/lib/agent";
import { nowMs } from "@/lib/clock";
import { useDB, actions, computeCharges, openShift } from "@/lib/store";
import { peso } from "@/lib/billing";
import { useUser } from "@/lib/useUser";
import type { Bill, PayMethod, Payment, Settings } from "@/lib/types";
import { Btn, Chip, cx, Modal, inputCls } from "./ui";

type Target = { sessionId?: string; tabId?: string };

/** Hidden on screen; this is what the browser prints when no thermal printer agent is used. */
export function Receipt({ bill, settings }: { bill: Bill; settings: Settings }) {
  return (
    <div id="receipt">
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: 16 }}>{settings.businessName}</div>
      <div style={{ textAlign: "center" }}>{settings.address}</div>
      {settings.phone && <div style={{ textAlign: "center" }}>{settings.phone}</div>}
      <div style={{ textAlign: "center", margin: "4px 0" }}>ACKNOWLEDGEMENT RECEIPT</div>
      <div>Bill #{String(bill.no).padStart(5, "0")}</div>
      <div>{new Date(bill.at).toLocaleString("en-PH")}</div>
      <div>{bill.tableLabel}</div>
      <div>Cashier: {bill.cashier}</div>
      <hr />
      {bill.lines.map((l, i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
          <span>{l.qty > 1 ? `${l.qty}x ` : ""}{l.label}</span>
          <span>{l.amount.toFixed(2)}</span>
        </div>
      ))}
      <hr />
      {bill.discount > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between" }}><span>{bill.discountLabel}</span><span>-{bill.discount.toFixed(2)}</span></div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 15 }}><span>TOTAL</span><span>{bill.total.toFixed(2)}</span></div>
      {bill.payments.map((p, i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between" }}>
          <span>{p.method.toUpperCase()}{p.ref ? ` (${p.ref})` : ""}</span><span>{p.amount.toFixed(2)}</span>
        </div>
      ))}
      {bill.change > 0 && <div style={{ display: "flex", justifyContent: "space-between" }}><span>CHANGE</span><span>{bill.change.toFixed(2)}</span></div>}
      <hr />
      <div style={{ textAlign: "center" }}>{settings.receiptFooter}</div>
      <div style={{ textAlign: "center", fontSize: 10, marginTop: 4 }}>This is not an official receipt.</div>
    </div>
  );
}

const METHODS: { id: PayMethod; label: string; Icon: typeof Banknote }[] = [
  { id: "cash", label: "Cash", Icon: Banknote },
  { id: "gcash", label: "GCash", Icon: Smartphone },
  { id: "card", label: "Card", Icon: CreditCard },
];
const r2 = (n: number) => Math.round(n * 100) / 100;

export default function Checkout({ target, onClose, onDone }: { target: Target; onClose: () => void; onDone?: () => void }) {
  const d = useDB();
  const user = useUser();
  const c = computeCharges(d, target, nowMs());
  const [disc, setDisc] = useState<{ label: string; pct: number; key: string }>({ label: "", pct: 0, key: "none" });
  const [customPct, setCustomPct] = useState("");
  const [method, setMethod] = useState<PayMethod>("cash");
  const [payments, setPayments] = useState<Payment[]>([]);
  const [amt, setAmt] = useState("");
  const [ref, setRef] = useState("");
  const [split, setSplit] = useState(2);
  const [showSplit, setShowSplit] = useState(false);
  const [done, setDone] = useState<Bill | null>(null);
  const shift = openShift(d);

  const discAmt = r2((c.subtotal * disc.pct) / 100);
  const total = r2(c.subtotal - discAmt);
  const paid = r2(payments.reduce((a, p) => a + p.amount, 0));
  const remaining = Math.max(0, r2(total - paid));
  const change = Math.max(0, r2(paid - total));
  const share = Math.min(remaining || total, Math.ceil((total / split) * 100) / 100);
  const needRef = method === "gcash" && !ref.trim();
  const tender = Array.from(new Set([remaining, Math.ceil(remaining / 50) * 50, Math.ceil(remaining / 100) * 100, Math.ceil(remaining / 500) * 500, Math.ceil(remaining / 1000) * 1000])).filter((x) => x >= remaining && x > 0).slice(0, 5);

  const addPay = (val?: number) => {
    const n = r2(val ?? (parseFloat(amt) || remaining));
    if (n <= 0 || needRef) return;
    setPayments((p) => [...p, { method, amount: n, ref: ref.trim() || undefined }]);
    setAmt(""); setRef("");
  };

  const printNow = async (b: Bill) => {
    const cfg = getAgentLocal();
    const cash = b.payments.some((p) => p.method === "cash") && cfg.drawerOnCash;
    if (!(await printBillViaAgent(b, d.settings, cash))) window.print();
  };
  const afterPay = async (b: Bill) => {
    const cfg = getAgentLocal();
    if (!agentReady()) return;
    if (cfg.autoPrint) await printNow(b);
    else if (b.payments.some((p) => p.method === "cash") && cfg.drawerOnCash) await openDrawerViaAgent();
  };
  const finish = () => {
    const b = actions.checkout(user?.name ?? "?", target, { label: disc.label, pct: disc.pct }, payments);
    if (b) { setDone(b); void afterPay(b); }
  };
  const close = () => { onClose(); if (done) onDone?.(); };

  /* ---------------- paid ---------------- */
  if (done) {
    const usedAgent = agentReady();
    return (
      <Modal title={`Bill #${String(done.no).padStart(5, "0")} paid`} onClose={close}>
        <div className="text-center">
          <div className="mx-auto mb-4 grid h-20 w-20 place-items-center rounded-full bg-ok/15 text-ok ring-8 ring-ok/5"><Check size={40} strokeWidth={2.5} /></div>
          <div className="text-xs font-bold uppercase tracking-[.16em] text-mute">Total paid</div>
          <div className="num font-display text-4xl font-black text-amber">{peso(done.total)}</div>
          <div className="mt-1 text-sm text-mute">{done.tableLabel}</div>
          {done.change > 0 && (
            <div className="mx-auto mt-5 max-w-xs rounded-2xl border border-ok/40 bg-ok/10 px-4 py-3">
              <div className="text-xs font-bold uppercase tracking-[.14em] text-ok">Give change</div>
              <div className="num font-display text-3xl font-black text-ok">{peso(done.change)}</div>
            </div>
          )}
          <div className="mt-6 grid gap-2">
            <Btn v="primary" size="lg" onClick={() => void printNow(done)}><Printer size={20} className="mr-2 inline -mt-0.5" />{usedAgent ? "Print receipt again" : "Print receipt"}</Btn>
            {usedAgent && done.payments.some((p) => p.method === "cash") && <Btn onClick={() => void openDrawerViaAgent()}><Vault size={18} className="mr-2 inline -mt-0.5" />Open cash drawer</Btn>}
            <Btn v="ghost" onClick={close}>Done</Btn>
          </div>
        </div>
        <Receipt bill={done} settings={d.settings} />
      </Modal>
    );
  }

  const reason = FEATURES.shift && !shift ? "Open a shift first" : c.lines.length === 0 ? "Nothing to bill" : paid + 0.001 < total ? `${peso(remaining)} still to pay` : "";

  return (
    <Modal title={`Checkout, ${c.label}`} onClose={close} wide>
      {FEATURES.shift && !shift && (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-ember/50 bg-ember/10 p-3 text-sm text-ember">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <span>No shift is open. Open one from the Shift page first, so this sale lands in the right cash drawer.</span>
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-[1fr_1.05fr]">
        {/* ---------- bill ---------- */}
        <div className="space-y-4">
          <div className="rounded-3xl border border-line bg-night p-4">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-[.14em] text-mute">Bill</div>
            <ul className="max-h-60 space-y-1 overflow-y-auto pr-1">
              {c.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{l.qty > 1 && <b className="num text-mute">{l.qty} x </b>}{l.label}</span>
                  <span className="num shrink-0 font-semibold">{peso(l.amount)}</span>
                </li>
              ))}
              {c.lines.length === 0 && <li className="text-sm text-mute">Nothing to bill.</li>}
            </ul>
            <div className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between"><span className="text-mute">Subtotal</span><span className="num">{peso(c.subtotal)}</span></div>
              {discAmt > 0 && <div className="flex justify-between text-ok"><span>{disc.label}</span><span className="num">-{peso(discAmt)}</span></div>}
              <div className="flex items-baseline justify-between pt-1"><span className="font-semibold">Total due</span><span className="num font-display text-3xl font-black text-amber">{peso(total)}</span></div>
            </div>
          </div>

          <div>
            <div className="mb-2 text-[11px] font-bold uppercase tracking-[.14em] text-mute">Discount</div>
            <div className="flex flex-wrap gap-2">
              {[
                { key: "none", label: "None", pct: 0, text: "" },
                { key: "sc", label: `Senior ${d.settings.scDiscountPct}%`, pct: d.settings.scDiscountPct, text: "Senior Citizen" },
                { key: "pwd", label: `PWD ${d.settings.scDiscountPct}%`, pct: d.settings.scDiscountPct, text: "PWD" },
              ].map((o) => (
                <button key={o.key} onClick={() => { setDisc({ label: o.text, pct: o.pct, key: o.key }); setCustomPct(""); }} className={cx("min-h-11 rounded-xl px-4 text-sm font-semibold transition", disc.key === o.key ? "bg-amber text-night" : "bg-surface2 hover:bg-line")}>{o.label}</button>
              ))}
              <div className={cx("flex min-h-11 items-center gap-1 rounded-xl border px-3 transition", disc.key === "custom" ? "border-amber" : "border-line")}>
                <input aria-label="Custom discount percent" className="num w-12 bg-transparent text-sm outline-none" inputMode="decimal" placeholder="Other" value={customPct}
                  onChange={(e) => { setCustomPct(e.target.value); const v = Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)); setDisc(v ? { label: `Discount ${v}%`, pct: v, key: "custom" } : { label: "", pct: 0, key: "none" }); }} />
                <span className="text-sm text-mute">%</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-line">
            <button className="flex w-full items-center justify-between px-4 py-3 text-left" onClick={() => setShowSplit((s) => !s)}>
              <span className="flex items-center gap-2 text-sm font-semibold"><Users size={16} className="text-mute" />Split the bill</span>
              <ChevronDown size={18} className={cx("text-mute transition", showSplit && "rotate-180")} />
            </button>
            {showSplit && (
              <div className="border-t border-line px-4 py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <button aria-label="Fewer people" className="grid h-10 w-10 place-items-center rounded-xl bg-surface2" onClick={() => setSplit((s) => Math.max(2, s - 1))}><Minus size={16} /></button>
                    <span className="num w-8 text-center text-lg font-black">{split}</span>
                    <button aria-label="More people" className="grid h-10 w-10 place-items-center rounded-xl bg-surface2" onClick={() => setSplit((s) => s + 1)}><Plus size={16} /></button>
                    <span className="text-sm text-mute">people</span>
                  </div>
                  <div className="text-right"><div className="text-xs text-mute">Each pays</div><div className="num font-display text-xl font-black">{peso(share)}</div></div>
                </div>
                <Btn size="sm" className="mt-3 w-full" disabled={remaining <= 0 || needRef} onClick={() => addPay(share)}>Add one share as a {METHODS.find((m) => m.id === method)?.label} payment</Btn>
                {needRef && <p className="mt-1.5 text-xs text-ember">Enter the GCash reference first.</p>}
              </div>
            )}
          </div>
        </div>

        {/* ---------- payment ---------- */}
        <div className="space-y-4">
          <div className="rounded-3xl border border-line bg-night p-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div><div className="text-[11px] font-bold uppercase tracking-[.12em] text-mute">Due</div><div className="num font-display text-xl font-black">{peso(total)}</div></div>
              <div><div className="text-[11px] font-bold uppercase tracking-[.12em] text-mute">Paid</div><div className="num font-display text-xl font-black text-ok">{peso(paid)}</div></div>
              <div><div className="text-[11px] font-bold uppercase tracking-[.12em] text-mute">{change > 0 ? "Change" : "Left"}</div><div className={cx("num font-display text-xl font-black", change > 0 ? "text-ok" : remaining > 0 ? "text-amber" : "")}>{peso(change > 0 ? change : remaining)}</div></div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {METHODS.map(({ id, label, Icon }) => (
              <button key={id} onClick={() => setMethod(id)} className={cx("flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border text-sm font-bold transition", method === id ? "border-amber bg-amber/10 text-amber" : "border-line text-mute hover:border-mute hover:text-ink")}>
                <Icon size={22} />{label}
              </button>
            ))}
          </div>

          {method === "gcash" && (
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-[.14em] text-mute">GCash reference number (required)</label>
              <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. 1234 567 890123" />
            </div>
          )}

          {remaining > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[.14em] text-mute">{method === "cash" ? "Cash received" : "Amount"}</div>
              <div className="flex gap-2">
                <input className={cx(inputCls, "num text-xl font-bold")} inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder={String(remaining)} onKeyDown={(e) => e.key === "Enter" && addPay()} />
                <Btn v="primary" disabled={needRef} onClick={() => addPay()}>Add</Btn>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {tender.map((q, i) => (
                  <button key={q} disabled={needRef} onClick={() => addPay(q)} className={cx("num min-h-11 rounded-xl px-4 text-sm font-bold transition disabled:opacity-40", i === 0 ? "bg-ok/15 text-ok hover:bg-ok/25" : "bg-surface2 hover:bg-line")}>{i === 0 ? "Exact " : ""}{peso(q).replace(".00", "")}</button>
                ))}
              </div>
            </div>
          )}

          {payments.length > 0 && (
            <ul className="space-y-1.5">
              {payments.map((p, i) => {
                const M = METHODS.find((m) => m.id === p.method)!;
                return (
                  <li key={i} className="flex items-center gap-3 rounded-xl bg-night px-3 py-2.5 text-sm">
                    <M.Icon size={17} className="text-mute" />
                    <span className="flex-1">{M.label}{p.ref && <span className="ml-2 text-xs text-mute">ref {p.ref}</span>}</span>
                    <b className="num">{peso(p.amount)}</b>
                    <button aria-label="Remove payment" className="grid h-8 w-8 place-items-center rounded-lg text-mute transition hover:bg-danger/15 hover:text-danger" onClick={() => setPayments((x) => x.filter((_, j) => j !== i))}><X size={16} /></button>
                  </li>
                );
              })}
            </ul>
          )}

          <div>
            <Btn v="primary" size="lg" className="w-full" disabled={!!reason} onClick={finish}>
              {reason ? reason : <><Check size={20} className="mr-2 inline -mt-0.5" />Complete payment, {peso(total)}</>}
            </Btn>
            {change > 0 && <div className="mt-2 flex justify-center"><Chip tone="ok">Change to give: {peso(change)}</Chip></div>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
