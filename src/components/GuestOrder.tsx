/* eslint-disable @next/next/no-img-element */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, Minus, Plus, Receipt } from "lucide-react";
import type { GuestView } from "@/lib/guest";
import { GUEST_LIMITS } from "@/lib/guest";
import { peso } from "@/lib/billing";
import { Btn, cx, inputCls, Modal } from "./ui";
import { Logo } from "./Logo";

const ID = "bb-guest";
const phoneId = () => {
  let v = "";
  try { v = localStorage.getItem(ID) ?? ""; } catch {}
  if (!v) {
    v = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
    try { localStorage.setItem(ID, v); } catch {}
  }
  return v;
};

const STATUS = {
  waiting: ["A waiter is checking your order", "text-amber"],
  rejected: ["Not confirmed. Please ask a waiter", "text-danger"],
  preparing: ["Being prepared", "text-amber"],
  ready: ["Ready, on the way to you", "text-ok"],
  served: ["Served", "text-mute"],
} as const;

/** What a customer sees after scanning the code on their table. */
export default function GuestOrder() {
  const [view, setView] = useState<GuestView | null>(null);
  const [menu, setMenu] = useState<NonNullable<GuestView["menu"]>>([]);
  const [cat, setCat] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [dead, setDead] = useState(false);
  const ids = useRef<{ table: number; phone: string }>({ table: 0, phone: "" });
  const menuAt = useRef(0);

  const refresh = useCallback(async () => {
    const { table, phone } = ids.current;
    const withMenu = Date.now() - menuAt.current > 60_000;
    try {
      const r = await fetch(`/api/guest?table=${table}&p=${phone}${withMenu ? "&menu=1" : ""}`, { cache: "no-store" });
      if (!r.ok) return setDead(true);
      const v = (await r.json()) as GuestView;
      if (v.menu) { setMenu(v.menu); menuAt.current = Date.now(); }
      setView(v); setDead(false);
    } catch {}
  }, []);

  useEffect(() => {
    ids.current = { table: Number(new URLSearchParams(window.location.search).get("table")), phone: phoneId() };
    void refresh();
    const t = setInterval(() => { if (!document.hidden) void refresh(); }, 8000);
    return () => clearInterval(t);
  }, [refresh]);

  const send = async (body: object, done: string) => {
    setBusy(true); setMessage("");
    try {
      const r = await fetch("/api/guest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...ids.current, ...body }) });
      const out = (await r.json().catch(() => ({}))) as { error?: string };
      setMessage(r.ok ? done : out.error ?? "That did not go through. Please try again.");
      menuAt.current = 0;
      await refresh();
      return r.ok;
    } catch {
      setMessage("No connection. Check your internet or call a waiter.");
      return false;
    } finally { setBusy(false); }
  };

  const lines = menu.filter((m) => cart[m.id]);
  const total = lines.reduce((a, m) => a + m.price * cart[m.id], 0);
  const cats = Array.from(new Set(menu.map((m) => m.category)));
  const active = cats.includes(cat) ? cat : cats[0];
  const add = (id: string, by: number) => setCart((c) => {
    const n = Math.min(GUEST_LIMITS.qty, Math.max(0, (c[id] ?? 0) + by));
    const next = { ...c, [id]: n };
    if (!n) delete next[id];
    return next;
  });
  const order = async () => {
    const sent = await send({ lines: lines.map((m, i) => ({ menuId: m.id, qty: cart[m.id], note: i === 0 ? note : "" })) }, "Order sent.");
    setReview(false);
    if (sent) { setCart({}); setNote(""); }
  };

  if (!view) {
    return <main className="grid min-h-dvh place-items-center p-6 text-center text-mute">{dead ? "This code is not working. Please order with a staff member." : "Loading the menu…"}</main>;
  }

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-3 pb-32 pt-4">
      <header className="flex items-center justify-between gap-3">
        <Logo className="h-12 w-auto" />
        <span className="rounded-full bg-amber px-3.5 py-1.5 font-display font-black text-night">{view.table}</span>
      </header>

      {!view.open && <p className="mt-4 rounded-2xl border border-amber/50 bg-amber/10 p-3 text-sm">You can look at the menu. To order, ask a staff member to start your table.</p>}
      {message && <p role="status" className="mt-4 rounded-2xl bg-surface2 p-3 text-sm font-semibold">{message}</p>}

      {view.open && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Btn disabled={busy} onClick={() => void send({ call: "waiter" }, "A waiter has been called.")}><BellRing size={16} className="mr-1.5 inline -mt-0.5" />Call a waiter</Btn>
          <Btn disabled={busy} onClick={() => void send({ call: "bill" }, "We are bringing your bill.")}><Receipt size={16} className="mr-1.5 inline -mt-0.5" />Bill please</Btn>
        </div>
      )}

      {view.orders.length > 0 && (
        <section className="mt-4 space-y-2">
          {view.orders.map((o) => (
            <div key={o.id} className="rounded-2xl border border-line bg-surface p-3 text-sm">
              <div className="flex justify-between gap-3"><b className={STATUS[o.status][1]}>{STATUS[o.status][0]}</b><span className="num font-bold">{peso(o.total)}</span></div>
              <div className="mt-1 text-mute">{o.lines.join(", ")}</div>
            </div>
          ))}
        </section>
      )}

      <nav className="sticky top-0 z-10 -mx-3 mt-4 flex gap-1.5 overflow-x-auto bg-night px-3 py-2">
        {cats.map((c) => <button key={c} onClick={() => setCat(c)} className={cx("min-h-10 shrink-0 rounded-full px-4 text-sm font-bold", c === active ? "bg-amber text-night" : "bg-surface text-mute")}>{c}</button>)}
      </nav>

      <ul className="divide-y divide-line/70">
        {menu.filter((m) => m.category === active).map((m) => (
          <li key={m.id} className={cx("flex items-center gap-3 py-3", m.out && "opacity-50")}>
            {m.photo && <img src={m.photo} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />}
            <div className="min-w-0 flex-1">
              <div className="font-semibold leading-snug">{m.name}</div>
              <div className="num text-amber">{peso(m.price)}</div>
            </div>
            {m.out ? <span className="text-sm font-bold text-danger">Sold out</span> : view.open && (cart[m.id] ? (
              <div className="flex items-center gap-1">
                <button aria-label={`Less ${m.name}`} onClick={() => add(m.id, -1)} className="grid h-11 w-11 place-items-center rounded-xl bg-surface2"><Minus size={18} /></button>
                <span className="num w-6 text-center font-black">{cart[m.id]}</span>
                <button aria-label={`More ${m.name}`} onClick={() => add(m.id, 1)} className="grid h-11 w-11 place-items-center rounded-xl bg-surface2"><Plus size={18} /></button>
              </div>
            ) : <Btn v="primary" onClick={() => add(m.id, 1)}>Add</Btn>)}
          </li>
        ))}
      </ul>

      {view.open && lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface p-3">
          <Btn v="primary" size="lg" className="mx-auto block w-full max-w-xl" onClick={() => setReview(true)}>See order, {peso(total)}</Btn>
        </div>
      )}

      {review && (
        <Modal title="Your order" onClose={() => setReview(false)}>
          <ul className="space-y-1.5">
            {lines.map((m) => <li key={m.id} className="flex justify-between gap-3"><span>{cart[m.id]} x {m.name}</span><span className="num">{peso(m.price * cart[m.id])}</span></li>)}
          </ul>
          <input className={cx(inputCls, "mt-3")} aria-label="Note for the kitchen" placeholder="Note, e.g. no onions" maxLength={GUEST_LIMITS.note} value={note} onChange={(e) => setNote(e.target.value)} />
          <Btn v="primary" size="lg" className="mt-3 w-full" disabled={busy || !lines.length} onClick={() => void order()}>Order, {peso(total)}</Btn>
          <p className="mt-2 text-center text-xs text-mute">You pay at the end, with your table bill.</p>
        </Modal>
      )}
    </main>
  );
}
