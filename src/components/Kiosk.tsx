"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Minus, NotebookPen, Plus, Receipt, ShoppingBag, Utensils, X } from "lucide-react";
import { actions, activeSessionFor, logout, ordersFor, useDB } from "@/lib/store";
import { peso } from "@/lib/billing";
import { setSyncKey, useSyncStatus } from "@/lib/syncClient";
import type { MenuItem, OrderItem, Service } from "@/lib/types";
import { Btn, cx, inputCls, ManagerGate, Modal } from "./ui";
import { Logo, LogoNeon } from "./Logo";
import { catIcon } from "./menuIcons";

const TABLE = "bb-kiosk-table";
const IDLE_MS = 120_000; // an abandoned cart is cleared after two minutes
const STATUS: Record<OrderItem["status"], [string, string]> = {
  new: ["Waiting", "text-mute"],
  preparing: ["Being prepared", "text-amber"],
  ready: ["On its way", "text-ok"],
  served: ["Served", "text-mute"],
};
interface Line { qty: number; note: string }

/** Self-order screen for the tablet on each table. Orders go straight to the bar and kitchen. */
export default function Kiosk() {
  const d = useDB();
  const sync = useSyncStatus();
  const [ready, setReady] = useState(false);
  const [tableId, setTableId] = useState("");
  const [service, setService] = useState<Service | null>(null);
  const [cat, setCat] = useState("");
  const [cart, setCart] = useState<Record<string, Line>>({});
  const [noteFor, setNoteFor] = useState("");
  const [sent, setSent] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const [showOrders, setShowOrders] = useState(false);
  const [exiting, setExiting] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);

  const reset = useCallback(() => {
    setService(null); setCart({}); setSent(false); setShowCart(false); setShowOrders(false); setNoteFor("");
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    // a guest must never land on a signed-in staff screen (staff previewing it from the sidebar stay signed in)
    if (!q.has("preview")) logout();
    const n = q.get("table");
    if (n) localStorage.setItem(TABLE, "t" + n);
    setTableId(localStorage.getItem(TABLE) ?? "");
    setReady(true);
  }, []);

  useEffect(() => {
    if (!service) return;
    let t = setTimeout(reset, IDLE_MS);
    const poke = () => { clearTimeout(t); t = setTimeout(reset, IDLE_MS); };
    window.addEventListener("pointerdown", poke);
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", poke); };
  }, [service, reset]);

  // staff exit: press and hold the logo, then enter a manager PIN
  const holdProps = {
    onPointerDown: () => { hold.current = setTimeout(() => setExiting(true), 1500); },
    onPointerUp: () => clearTimeout(hold.current),
    onPointerLeave: () => clearTimeout(hold.current),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  const leave = useCallback(() => { localStorage.removeItem(TABLE); window.location.href = "/"; }, []);
  const gate = exiting && <ManagerGate user={null} title="Leave table menu" onClose={() => setExiting(false)} onOk={leave} />;

  if (!ready) return <main className="min-h-dvh bg-night" />;

  const table = d.tables.find((t) => t.id === tableId);
  const needsKey = sync.state === "locked";

  if (!table || needsKey) return <Setup tables={d.tables} needsKey={needsKey} onPick={(id) => { localStorage.setItem(TABLE, id); setTableId(id); }} />;

  const session = activeSessionFor(d, table.id);
  const tab = d.tabs.find((t) => t.tableId === table.id && t.status === "open");
  const mine = session || tab ? ordersFor(d, session ? { sessionId: session.id } : { tabId: tab!.id }).flatMap((o) => o.items).filter((i) => !i.voided) : [];
  const unpaid = mine.filter((i) => !i.billId).reduce((a, i) => a + i.price * i.qty, 0);

  const menu = d.menu.filter((m) => m.active && m.station !== "none");
  const cats = Array.from(new Set(menu.map((m) => m.category)));
  const activeCat = cats.includes(cat) ? cat : cats[0] ?? "";
  const lines = Object.entries(cart).flatMap(([id, l]) => {
    const item = menu.find((m) => m.id === id);
    return item ? [{ item, ...l }] : [];
  });
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const total = lines.reduce((a, l) => a + l.qty * l.item.price, 0);

  const change = (m: MenuItem, by: number) => setCart((c) => {
    const qty = Math.min((c[m.id]?.qty ?? 0) + by, m.stock ?? 99);
    const next = { ...c };
    if (qty <= 0) delete next[m.id];
    else next[m.id] = { note: c[m.id]?.note ?? "", qty };
    return next;
  });
  const place = () => {
    if (!service || !lines.length) return;
    actions.kioskOrder(table.id, lines.map((l) => ({ menuId: l.item.id, qty: l.qty, note: l.note.trim() })), service);
    setCart({}); setShowCart(false); setSent(true);
  };

  const orders = (
    <Modal title={`${table.name}: your orders`} onClose={() => setShowOrders(false)}>
      {mine.length === 0 ? <p className="py-6 text-center text-mute">Nothing ordered yet.</p> : (
        <>
          <ul className="space-y-2">
            {mine.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl bg-night px-3 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{i.qty} x {i.name}{i.service === "takeout" ? " (take out)" : ""}</span>
                  <span className={cx("text-xs font-bold", STATUS[i.status][1])}>{STATUS[i.status][0]}</span>
                </span>
                <span className="num font-bold">{peso(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3"><span className="text-mute">Food and drinks to pay</span><span className="num font-display text-2xl font-black text-amber">{peso(unpaid)}</span></div>
          <p className="mt-2 text-xs text-mute">Pay at the counter. Table time is added there.</p>
        </>
      )}
    </Modal>
  );

  /* ---------- welcome ---------- */
  if (!service) {
    return (
      <main className="grid min-h-dvh select-none place-items-center bg-[radial-gradient(ellipse_at_top,rgba(245,165,36,.2),transparent_55%),radial-gradient(ellipse_at_bottom,rgba(232,100,27,.12),transparent_50%)] p-6">
        <div className="w-full max-w-2xl text-center">
          <div {...holdProps}><LogoNeon className="mx-auto max-w-md shadow-[0_0_70px_rgba(245,165,36,.3)]" /></div>
          <div className="mt-6 text-sm font-bold uppercase tracking-[.3em] text-amber">{table.name}</div>
          <h1 className="mt-1 font-display text-4xl font-black tracking-tight sm:text-5xl">Order from your table</h1>
          <div className="mt-8 grid grid-cols-2 gap-4">
            {([["dine-in", "Dine in", "Served to your table", Utensils], ["takeout", "Take out", "Packed to go", ShoppingBag]] as const).map(([id, label, hint, Ic]) => (
              <button key={id} onClick={() => setService(id)} className="group rounded-3xl border border-line bg-surface p-6 transition hover:border-amber hover:bg-amber/10 active:scale-95 sm:p-10">
                <Ic size={56} className="mx-auto text-amber" strokeWidth={1.5} />
                <div className="mt-4 font-display text-2xl font-black">{label}</div>
                <div className="mt-1 text-sm text-mute">{hint}</div>
              </button>
            ))}
          </div>
          {mine.length > 0 && <Btn v="ghost" className="mt-6" onClick={() => setShowOrders(true)}><Receipt size={18} className="mr-2 inline -mt-0.5" />See your orders ({peso(unpaid)})</Btn>}
        </div>
        {showOrders && orders}
        {gate}
      </main>
    );
  }

  if (sent) {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <div className="mx-auto grid h-28 w-28 place-items-center rounded-full bg-ok/15 text-ok ring-[12px] ring-ok/5"><Check size={60} strokeWidth={2.5} /></div>
          <h1 className="mt-6 font-display text-4xl font-black">Order sent!</h1>
          <p className="mt-2 text-lg text-mute">{service === "takeout" ? "We are packing it for take out." : `We will bring it to ${table.name}.`}</p>
          {sync.state !== "online" && <p className="mx-auto mt-3 max-w-sm rounded-xl bg-danger/15 p-3 text-sm text-danger">This tablet is not connected right now. Please also tell a staff member your order.</p>}
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Btn v="primary" size="lg" onClick={() => setSent(false)}>Order more</Btn>
            <Btn size="lg" onClick={reset}>Done</Btn>
          </div>
        </div>
      </main>
    );
  }

  /* ---------- menu ---------- */
  const cartPanel = (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {lines.length === 0 && <p className="py-10 text-center text-sm text-mute">Tap something on the menu to add it.</p>}
        {lines.map(({ item, qty, note }) => (
          <div key={item.id} className="rounded-2xl bg-surface2/60 p-3">
            <div className="flex justify-between gap-2"><span className="font-semibold">{item.name}</span><span className="num font-black">{peso(item.price * qty).replace(".00", "")}</span></div>
            <div className="mt-2 flex items-center gap-2">
              <button aria-label={`One less ${item.name}`} className="grid h-11 w-11 place-items-center rounded-xl bg-surface" onClick={() => change(item, -1)}><Minus size={18} /></button>
              <span className="num w-8 text-center text-lg font-black">{qty}</span>
              <button aria-label={`One more ${item.name}`} className="grid h-11 w-11 place-items-center rounded-xl bg-surface" onClick={() => change(item, 1)}><Plus size={18} /></button>
              <button aria-label={`Note for ${item.name}`} className={cx("ml-auto grid h-11 w-11 place-items-center rounded-xl", note ? "bg-ember/20 text-ember" : "bg-surface text-mute")} onClick={() => setNoteFor(noteFor === item.id ? "" : item.id)}><NotebookPen size={18} /></button>
            </div>
            {(noteFor === item.id || note) && (
              <input className={cx(inputCls, "mt-2 min-h-10 py-1 text-sm")} maxLength={80} placeholder="e.g. no onions, extra ice" value={note} onChange={(e) => setCart((c) => ({ ...c, [item.id]: { qty, note: e.target.value } }))} />
            )}
          </div>
        ))}
      </div>
      <div className="border-t border-line p-4">
        <div className="mb-3 flex items-baseline justify-between"><span className="text-mute">Total</span><span className="num font-display text-3xl font-black text-amber">{peso(total)}</span></div>
        <Btn v="primary" size="lg" className="w-full" disabled={!lines.length} onClick={place}>Place order</Btn>
      </div>
    </div>
  );

  return (
    <main className="flex h-dvh select-none flex-col">
      <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5">
        <button aria-label="Back to start" onClick={reset} className="grid h-12 w-12 place-items-center rounded-2xl bg-surface2"><ArrowLeft size={22} /></button>
        <div {...holdProps}><Logo className="h-11" /></div>
        <div className="ml-auto text-right leading-tight">
          <div className="font-display font-black">{table.name}</div>
          <button className="text-xs font-bold uppercase tracking-wider text-amber" onClick={() => setService(service === "dine-in" ? "takeout" : "dine-in")}>{service === "dine-in" ? "Dine in" : "Take out"} · change</button>
        </div>
        <Btn size="sm" onClick={() => setShowOrders(true)}><Receipt size={16} className="mr-1.5 inline -mt-0.5" />My orders</Btn>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 gap-2 overflow-x-auto p-3">
            {cats.map((c) => {
              const Ic = catIcon(c);
              return (
                <button key={c} onClick={() => setCat(c)} className={cx("flex min-h-14 shrink-0 items-center gap-2 rounded-2xl px-5 font-bold transition", activeCat === c ? "bg-amber text-night shadow-[0_0_20px_rgba(245,165,36,.35)]" : "bg-surface text-ink/80")}>
                  <Ic size={20} />{c}
                </button>
              );
            })}
          </div>
          <div className="grid flex-1 auto-rows-max grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3 overflow-y-auto p-3 pt-0">
            {menu.filter((m) => m.category === activeCat).map((m) => {
              const Ic = catIcon(m.category);
              const n = cart[m.id]?.qty ?? 0;
              const out = m.stock !== undefined && m.stock <= 0;
              return (
                <button key={m.id} disabled={out} onClick={() => change(m, 1)} className={cx("relative overflow-hidden rounded-3xl border bg-surface text-left transition active:scale-95 disabled:opacity-40", n ? "border-amber" : "border-line")}>
                  <div className="grid h-24 place-items-center bg-[radial-gradient(circle_at_50%_30%,rgba(245,165,36,.22),transparent_70%)]"><Ic size={44} strokeWidth={1.3} className="text-amber" /></div>
                  <div className="p-3.5">
                    <div className="min-h-11 font-semibold leading-snug">{m.name}</div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="num font-display text-xl font-black text-amber">{out ? "Sold out" : peso(m.price).replace(".00", "")}</span>
                      <span className="grid h-9 w-9 place-items-center rounded-full bg-amber text-night"><Plus size={20} /></span>
                    </div>
                  </div>
                  {n > 0 && <span className="num absolute right-2 top-2 grid h-8 min-w-8 place-items-center rounded-full bg-amber px-2 font-black text-night">{n}</span>}
                </button>
              );
            })}
          </div>
        </div>
        <aside className="hidden w-80 shrink-0 border-l border-line bg-surface md:block">{cartPanel}</aside>
      </div>

      <div className="border-t border-line bg-surface p-3 md:hidden">
        <Btn v="primary" size="lg" className="w-full" disabled={!count} onClick={() => setShowCart(true)}>{count ? `View order (${count}) · ${peso(total)}` : "Your order is empty"}</Btn>
      </div>
      {showCart && (
        <div className="fixed inset-0 z-40 flex flex-col bg-night md:hidden">
          <div className="flex items-center justify-between border-b border-line p-4"><h2 className="font-display text-xl font-black">Your order</h2><button aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full bg-surface2" onClick={() => setShowCart(false)}><X size={20} /></button></div>
          <div className="min-h-0 flex-1">{cartPanel}</div>
        </div>
      )}
      {showOrders && orders}
      {gate}
    </main>
  );
}

/** One-time setup by staff: which table this tablet sits on, and the sync key if the shop uses one. */
function Setup({ tables, needsKey, onPick }: { tables: { id: string; number: number; name: string }[]; needsKey: boolean; onPick: (id: string) => void }) {
  const [key, setKey] = useState("");
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-md text-center">
        <div className="mb-6 flex justify-center"><Logo className="h-20" /></div>
        {needsKey ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setSyncKey(key.trim()); }}>
            <h1 className="font-display text-2xl font-black">Enter the sync key</h1>
            <p className="text-sm text-mute">The same key as on the cashier computer, so orders from this tablet reach the bar.</p>
            <input className={inputCls} type="password" value={key} onChange={(e) => setKey(e.target.value)} />
            <Btn v="primary" size="lg" className="w-full" type="submit">Connect</Btn>
          </form>
        ) : (
          <>
            <h1 className="font-display text-2xl font-black">Which table is this tablet on?</h1>
            <div className="mt-5 grid grid-cols-4 gap-3">
              {tables.map((t) => <button key={t.id} aria-label={t.name} onClick={() => onPick(t.id)} className="num h-20 rounded-2xl border border-line bg-surface font-display text-2xl font-black transition hover:border-amber">{t.number}</button>)}
            </div>
            <p className="mt-5 text-xs text-mute">To leave the menu later, press and hold the logo, then enter a manager PIN.</p>
          </>
        )}
      </div>
    </main>
  );
}
