"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChefHat, ShoppingBag, Utensils, Minus, NotebookPen, Plus, Search, Send, Trash2, Wine, X, ClipboardList } from "lucide-react";
import { useDB, actions, ordersFor, isManager } from "@/lib/store";
import { peso } from "@/lib/billing";
import { useUser } from "@/lib/useUser";
import type { OrderItem, Service } from "@/lib/types";
import { Btn, Chip, cx, ManagerGate, Modal, inputCls } from "./ui";
import { catIcon } from "./menuIcons";

type Target = { sessionId?: string; tabId?: string };

const STATUS: Record<OrderItem["status"], [string, "mute" | "amber" | "ok"]> = {
  new: ["Not sent", "mute"],
  preparing: ["Preparing", "amber"],
  ready: ["Ready", "ok"],
  served: ["Served", "mute"],
};

export default function OrderPanel({ target, compact }: { target: Target; compact?: boolean }) {
  const d = useDB();
  const user = useUser();
  const cats = useMemo(() => Array.from(new Set(d.menu.filter((m) => m.active).map((m) => m.category))), [d.menu]);
  const [cat, setCat] = useState<string>("");
  const [q, setQ] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const [service, setService] = useState<Service>("dine-in");
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [voidId, setVoidId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [gate, setGate] = useState<string | null>(null);
  const flashT = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(flashT.current), []);

  const activeCat = cat || cats[0] || "";
  const items = ordersFor(d, target).flatMap((o) => o.items);
  const live = items.filter((i) => !i.voided);
  const voided = items.filter((i) => i.voided);
  const fresh = live.filter((i) => i.status === "new");
  const sent = live.filter((i) => i.status !== "new");
  const total = live.filter((i) => !i.billId).reduce((a, i) => a + i.price * i.qty, 0);
  const sendable = fresh.filter((i) => i.station !== "none");
  const shown = d.menu.filter((m) => m.active && (q ? m.name.toLowerCase().includes(q.toLowerCase()) : m.category === activeCat));
  const inCart = (menuId: string) => live.filter((i) => i.menuItemId === menuId).reduce((a, i) => a + i.qty, 0);
  const catCount = (c: string) => live.filter((i) => d.menu.find((m) => m.id === i.menuItemId)?.category === c).reduce((a, i) => a + i.qty, 0);

  const add = (m: (typeof d.menu)[number]) => {
    actions.addItem(target, m, 1, "", service);
    setFlash(m.id);
    clearTimeout(flashT.current);
    flashT.current = setTimeout(() => setFlash(null), 350);
  };

  const row = (i: OrderItem, editable: boolean) => (
    <li key={i.id} className="rounded-2xl bg-surface p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{i.name}</div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-mute">
            <span className="num">{peso(i.price).replace(".00", "")} each</span>
            {i.station !== "none" && <Chip tone={STATUS[i.status][1]}>{STATUS[i.status][0]}</Chip>}
            {i.billId && <Chip tone="ok">Paid</Chip>}
            {editable
              ? <button className={cx("rounded-full px-2 py-0.5 font-semibold transition", i.service === "takeout" ? "bg-violet/20 text-violet" : "bg-surface2 hover:text-ink")} onClick={() => actions.setItemService(i.id, i.service === "takeout" ? "dine-in" : "takeout")}>{i.service === "takeout" ? "Take out" : "Dine in"}</button>
              : i.service === "takeout" && <Chip tone="violet">Take out</Chip>}
          </div>
          {i.note && <div className="mt-1 text-xs text-ember">Note: {i.note}</div>}
        </div>
        <div className="num font-display font-black">{peso(i.price * i.qty).replace(".00", "")}</div>
      </div>
      <div className="mt-2.5 flex items-center gap-1.5">
        {editable ? (
          <>
            <button aria-label="One less" className="grid h-10 w-10 place-items-center rounded-xl bg-surface2 transition active:scale-90" onClick={() => (i.qty > 1 ? actions.changeQty(i.id, -1) : actions.removeNewItem(i.id))}><Minus size={16} /></button>
            <span className="num w-8 text-center text-base font-black">{i.qty}</span>
            <button aria-label="One more" className="grid h-10 w-10 place-items-center rounded-xl bg-surface2 transition active:scale-90" onClick={() => actions.changeQty(i.id, 1)}><Plus size={16} /></button>
            <button aria-label="Add note" className={cx("ml-2 grid h-10 w-10 place-items-center rounded-xl transition", i.note ? "bg-ember/15 text-ember" : "bg-surface2 text-mute hover:text-ink")} onClick={() => setNoteFor(noteFor === i.id ? null : i.id)}><NotebookPen size={16} /></button>
            <button aria-label="Remove item" className="ml-auto grid h-10 w-10 place-items-center rounded-xl text-mute transition hover:bg-danger/15 hover:text-danger" onClick={() => actions.removeNewItem(i.id)}><Trash2 size={16} /></button>
          </>
        ) : (
          <>
            <span className="num rounded-lg bg-surface2 px-2.5 py-1 text-sm font-bold">x {i.qty}</span>
            {!i.billId && <button className="ml-auto text-xs font-semibold text-mute transition hover:text-danger" onClick={() => (isManager(user) ? setVoidId(i.id) : setGate(i.id))}>Void</button>}
          </>
        )}
      </div>
      {editable && noteFor === i.id && (
        <input autoFocus className={cx(inputCls, "mt-2 min-h-10 py-1 text-sm")} placeholder="e.g. no onions, extra ice" defaultValue={i.note ?? ""} onBlur={(e) => { actions.setItemNote(i.id, e.target.value); setNoteFor(null); }} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
      )}
    </li>
  );

  const cart = (
    <div className={cx("flex flex-col rounded-3xl border border-line bg-night", !compact && "lg:sticky lg:top-0 lg:max-h-[70vh]")}>
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h3 className="flex items-center gap-2 font-display font-extrabold"><ClipboardList size={17} className="text-amber" />Current order</h3>
        <span className="num text-sm text-mute">{live.reduce((a, i) => a + i.qty, 0)} items</span>
      </div>
      <div className="grid grid-cols-2 gap-2 border-b border-line p-3">
        {([["dine-in", "Dine in", Utensils], ["takeout", "Take out", ShoppingBag]] as const).map(([id, label, Ic]) => (
          <button key={id} aria-pressed={service === id} onClick={() => setService(id)} className={cx("flex min-h-11 items-center justify-center gap-2 rounded-xl border text-sm font-bold transition", service === id ? "border-amber bg-amber/10 text-amber" : "border-line text-mute hover:text-ink")}><Ic size={16} />{label}</button>
        ))}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {live.length === 0 && <div className="py-8 text-center"><p className="text-sm font-semibold">Nothing ordered yet</p><p className="mt-1 text-xs text-mute">Tap an item on the menu to add it.</p></div>}
        {fresh.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-bold uppercase tracking-[.14em] text-mute"><span>New, not sent</span><span>{fresh.reduce((a, i) => a + i.qty, 0)}</span></div>
            <ul className="space-y-2">{fresh.map((i) => row(i, !i.billId))}</ul>
          </div>
        )}
        {sent.length > 0 && (
          <div>
            <div className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-[.14em] text-mute">Already sent</div>
            <ul className="space-y-2">{sent.map((i) => row(i, false))}</ul>
          </div>
        )}
        {voided.length > 0 && <p className="px-1 text-xs text-mute">{voided.length} voided item{voided.length > 1 ? "s" : ""} not charged.</p>}
      </div>
      <div className="border-t border-line p-3">
        <div className="mb-2 flex items-baseline justify-between px-1"><span className="text-sm text-mute">Order total</span><span className="num font-display text-2xl font-black text-amber">{peso(total)}</span></div>
        <Btn v="primary" size="lg" className="w-full" disabled={sendable.length === 0} onClick={() => actions.sendAll(target)}>
          <Send size={17} className="mr-2 inline -mt-0.5" />{sendable.length > 0 ? `Send ${sendable.reduce((a, i) => a + i.qty, 0)} to bar and kitchen` : "Nothing new to send"}
        </Btn>
      </div>
    </div>
  );

  return (
    <div className={cx("grid gap-4", !compact && "lg:grid-cols-[1fr_21rem]")}>
      {compact && cart}
      <div className="min-w-0">
        <div className="relative mb-3">
          <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
          <input className={cx(inputCls, "pl-10 pr-10")} placeholder="Search the menu" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && <button aria-label="Clear search" className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-mute hover:text-ink" onClick={() => setQ("")}><X size={16} /></button>}
        </div>
        {!q && (
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
            {cats.map((c) => {
              const n = catCount(c);
              return (
                <button key={c} onClick={() => setCat(c)} className={cx("flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-bold transition", activeCat === c ? "bg-amber text-night" : "bg-surface text-ink/80 hover:text-ink")}>
                  {(() => { const Ic = catIcon(c); return <Ic size={16} />; })()}{c}{n > 0 && <span className={cx("num grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px]", activeCat === c ? "bg-night/25" : "bg-amber text-night")}>{n}</span>}
                </button>
              );
            })}
          </div>
        )}
        <div className={cx("grid gap-2.5", compact ? "grid-cols-2" : "grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]")}>
          {shown.map((m) => {
            const out = m.stock !== undefined && m.stock <= 0;
            const n = inCart(m.id);
            const low = m.stock !== undefined && m.stock > 0 && m.stock <= 10;
            return (
              <button
                key={m.id}
                disabled={out}
                onClick={() => add(m)}
                className={cx(
                  "group relative flex min-h-28 flex-col justify-between rounded-2xl border bg-surface p-3.5 text-left transition duration-150 active:scale-[.96] disabled:opacity-40",
                  flash === m.id ? "border-amber bg-amber/15 scale-[.97]" : n > 0 ? "border-amber/50" : "border-line hover:border-amber/60 hover:bg-surface2"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="flex min-w-0 items-start gap-2.5">
                    {(() => { const Ic = catIcon(m.category); return <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber/12 text-amber"><Ic size={19} strokeWidth={1.7} /></span>; })()}
                    <span className="font-semibold leading-snug">{m.name}</span>
                  </span>
                  {n > 0 && <span className="num grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-amber px-1.5 text-xs font-black text-night">{n}</span>}
                </div>
                <div className="mt-3 flex items-end justify-between">
                  <span className="num font-display text-xl font-black text-amber">{peso(m.price).replace(".00", "")}</span>
                  <span className="flex items-center gap-1.5 text-xs">
                    {m.station !== "none" && (m.station === "bar" ? <Wine size={14} className="text-mute" /> : <ChefHat size={14} className="text-mute" />)}
                    {m.stock !== undefined && <span className={cx("font-semibold", out ? "text-danger" : low ? "text-ember" : "text-mute")}>{out ? "Out" : `${m.stock} left`}</span>}
                  </span>
                </div>
              </button>
            );
          })}
          {shown.length === 0 && <p className="col-span-full rounded-2xl border border-dashed border-line py-10 text-center text-sm text-mute">No items match.</p>}
        </div>
      </div>
      {!compact && cart}

      {gate && <ManagerGate user={user} title="Void item" onClose={() => setGate(null)} onOk={() => { setVoidId(gate); setGate(null); }} />}
      {voidId && (
        <Modal title="Void item" onClose={() => setVoidId(null)}>
          <p className="mb-3 text-sm text-mute">The item stays on record but is not charged.</p>
          <input autoFocus className={inputCls} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Btn v="danger" className="mt-3 w-full" disabled={!reason.trim()} onClick={() => { actions.voidItem(user?.name ?? "?", voidId, reason.trim()); setVoidId(null); setReason(""); }}>Void item</Btn>
        </Modal>
      )}
    </div>
  );
}
