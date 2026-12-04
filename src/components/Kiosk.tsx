"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, BellRing, Check, CircleDot, Clock, LayoutGrid, Minus, NotebookPen, Plus, Receipt, Search, ShoppingBag, ShoppingCart, Utensils, Wallet, X } from "lucide-react";
import { actions, activeSessionFor, computeCharges, logout, ordersFor, useDB } from "@/lib/store";
import { fmtDur, isPaused, peso, playedMs, prepaidLeftMs } from "@/lib/billing";
import { CALL_COOLDOWN_MS, CALL_LABEL, callWait } from "@/lib/calls";
import { setSyncKey, useSyncStatus } from "@/lib/syncClient";
import type { CallKind, MenuItem, OrderItem, Service } from "@/lib/types";
import { Btn, cx, inputCls, ManagerGate, Modal, useNow } from "./ui";
import { FoodArt } from "./FoodArt";
import { PoolBall } from "./Floor";
import { Logo, LogoNeon } from "./Logo";
import { catIcon } from "./menuIcons";
import { Accepted } from "./PayBadges";

const TABLE = "bb-kiosk-table";
const ORDER_WAIT_MS = 20_000; // between two orders from one tablet
const MAX_QTY = 20;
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
  const [cat, setCat] = useState("All");
  const [q, setQ] = useState("");
  const now = useNow(1000);
  const [cart, setCart] = useState<Record<string, Line>>({});
  const [noteFor, setNoteFor] = useState("");
  const [sent, setSent] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const [showOrders, setShowOrders] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [orderedAt, setOrderedAt] = useState(0);
  const [preview, setPreview] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);

  const reset = useCallback(() => {
    setService(null); setCart({}); setCat("All"); setQ(""); setSent(false); setShowCart(false); setShowOrders(false); setNoteFor("");
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    // a guest must never land on a signed-in staff screen (staff previewing it from the sidebar stay signed in)
    if (!q.has("preview")) logout();
    setPreview(q.has("preview"));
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
  const activeCat = cats.includes(cat) ? cat : "All";
  const found = q.trim().toLowerCase();
  const sections = (found ? cats : activeCat === "All" ? cats : [activeCat])
    .map((c) => ({ c, items: menu.filter((m) => m.category === c && (!found || m.name.toLowerCase().includes(found))) }))
    .filter((x) => x.items.length);
  const lines = Object.entries(cart).flatMap(([id, l]) => {
    const item = menu.find((m) => m.id === id);
    return item && !item.soldOut ? [{ item, ...l }] : [];
  });
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const total = lines.reduce((a, l) => a + l.qty * l.item.price, 0);

  const change = (m: MenuItem, by: number) => setCart((c) => {
    const qty = Math.min((c[m.id]?.qty ?? 0) + by, m.stock ?? MAX_QTY, MAX_QTY);
    const next = { ...c };
    if (qty <= 0) delete next[m.id];
    else next[m.id] = { note: c[m.id]?.note ?? "", qty };
    return next;
  });
  const orderWait = Math.max(0, Math.ceil((ORDER_WAIT_MS - (now - orderedAt)) / 1000));
  const place = () => {
    if (!service || !lines.length || orderWait > 0) return;
    setOrderedAt(now);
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

  const calls = (
    <div className="grid grid-cols-3 gap-2">
      {([["setter", CircleDot], ["waiter", BellRing], ["bill", Wallet]] as [CallKind, typeof BellRing][]).map(([kind, Ic]) => {
        const c = table.calls?.[kind];
        const open = !!c && !c.doneAt;
        const wait = open ? 0 : Math.ceil(callWait(c, now) / 1000);
        return (
          <div key={kind} className="flex flex-col">
            <button disabled={open || wait > 0} onClick={() => actions.callStaff(table.id, kind)} className={cx("flex min-h-16 flex-1 items-center justify-center gap-2 rounded-2xl border px-2 text-center text-sm font-bold leading-tight transition active:scale-95", open ? (c.by ? "border-ok bg-ok/15 text-ok" : "pulse-soft border-ember bg-ember text-white") : wait ? "border-line bg-surface text-mute" : "border-line bg-surface hover:border-amber")}>
              <Ic size={20} className={open || wait ? "" : "text-amber"} />
              {open ? (c.by ? `${c.by} is coming` : "Called. Please wait") : wait ? `${CALL_LABEL[kind]} (${Math.min(wait, CALL_COOLDOWN_MS / 1000)}s)` : CALL_LABEL[kind]}
            </button>
            {open && !c.by && <button className="mt-1 self-center text-xs font-semibold text-mute underline" onClick={() => actions.endCall(table.id, kind)}>Cancel</button>}
          </div>
        );
      })}
    </div>
  );

  // the table's own clock and bill, live
  const left = session && session.mode === "prepaid" ? prepaidLeftMs(session, now) : 0;
  const status = (
    <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2 rounded-2xl border border-line bg-surface px-5 py-3">
      <div className="flex items-center gap-2">
        <Clock size={20} className="text-amber" />
        {session
          ? <><span className="text-xs font-bold uppercase tracking-wider text-mute">{session.status === "ended" ? "Time ended, total played" : isPaused(session) ? "Paused at" : session.mode === "prepaid" && left >= 0 ? "Time left" : "Time played"}</span><span className="num font-display text-2xl font-black">{fmtDur(session.mode === "prepaid" && left >= 0 && session.status === "active" ? left : playedMs(session, now))}</span></>
          : <span className="text-sm font-semibold text-mute">Table time has not started</span>}
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-mute">To pay</span>
        <span className="num font-display text-2xl font-black text-amber">{peso(session ? computeCharges(d, { sessionId: session.id }, now).subtotal : unpaid)}</span>
      </div>
    </div>
  );

  /* ---------- welcome ---------- */
  if (!service) {
    return (
      <main className="flex min-h-dvh select-none flex-col items-center justify-center gap-5 bg-[radial-gradient(ellipse_at_top,rgba(245,165,36,.25),transparent_55%),radial-gradient(ellipse_at_bottom,rgba(232,100,27,.18),transparent_55%)] p-5">
        <div {...holdProps} className="w-full max-w-md"><LogoNeon className="shadow-[0_0_70px_rgba(245,165,36,.35)]" /></div>
        <div className="flex items-center gap-3"><PoolBall n={table.number} className="h-12 w-12" /><h1 className="font-display text-3xl font-black tracking-tight sm:text-4xl">Billiard {table.name}</h1></div>
        <p className="-mt-2 text-center text-mute">Food and drinks you order here go on this table&apos;s bill and are brought to you.</p>
        <div className="grid w-full max-w-3xl grid-cols-2 gap-4">
          {([["dine-in", "Dine in", "Served to your table", Utensils], ["takeout", "Take out", "Packed to go", ShoppingBag]] as const).map(([id, label, hint, Ic]) => (
            <button key={id} onClick={() => setService(id)} className={cx("flex items-center justify-center gap-4 rounded-3xl p-5 text-left transition active:scale-95 sm:p-7", id === "dine-in" ? "bg-[linear-gradient(135deg,#ffbe45,#e8641b)] text-night shadow-[0_0_40px_rgba(245,165,36,.4)]" : "border-2 border-amber/60 bg-surface")}>
              <Ic size={48} strokeWidth={1.6} className={id === "dine-in" ? "" : "text-amber"} />
              <span><span className="block font-display text-2xl font-black sm:text-3xl">{label}</span><span className="block text-sm font-semibold opacity-70">{hint}</span></span>
            </button>
          ))}
        </div>
        <div className="w-full max-w-3xl space-y-3">{calls}{status}<Accepted settings={d.settings} /></div>
        {mine.length > 0 && <Btn v="ghost" onClick={() => setShowOrders(true)}><Receipt size={18} className="mr-2 inline -mt-0.5" />See your orders</Btn>}
        {preview && <button className="text-xs font-semibold text-mute underline" onClick={() => { localStorage.removeItem(TABLE); setTableId(""); }}>Preview only: choose another table</button>}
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
      <h2 className="hidden items-center gap-2 border-b border-line px-4 py-3 font-display text-lg font-black md:flex"><ShoppingCart size={20} className="text-amber" />Your order{count > 0 && <span className="num ml-auto rounded-full bg-amber px-2.5 py-0.5 text-sm text-night">{count}</span>}</h2>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {lines.length === 0 && <div className="py-12 text-center text-mute"><ShoppingCart size={40} className="mx-auto mb-3 opacity-50" /><p className="text-sm">Tap something on the menu to add it.</p></div>}
        {lines.map(({ item, qty, note }) => (
          <div key={item.id} className="rounded-2xl bg-surface2/60 p-3">
            <div className="flex items-center gap-3">{item.photo && <FoodArt item={item} className="h-14 w-14 shrink-0 rounded-xl" />}<span className="min-w-0 flex-1 font-semibold leading-tight">{item.name}</span><span className="num font-black text-amber">{peso(item.price * qty).replace(".00", "")}</span></div>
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
        <Btn v="primary" size="lg" className="w-full" disabled={!lines.length || orderWait > 0} onClick={place}>{orderWait > 0 && lines.length ? `Please wait ${Math.min(orderWait, ORDER_WAIT_MS / 1000)}s` : "Place order"}</Btn>
        <p className="mt-2 text-center text-xs text-mute">Added to {table.name}&apos;s bill.</p>
        <Accepted settings={d.settings} className="mt-3" />
      </div>
    </div>
  );

  return (
    <main className="flex h-dvh select-none flex-col">
      <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5">
        <button aria-label="Back to start" onClick={reset} className="grid h-12 w-12 place-items-center rounded-2xl bg-surface2"><ArrowLeft size={22} /></button>
        <div {...holdProps}><Logo className="h-11" /></div>
        <div className="ml-auto text-right leading-tight">
          <div className="font-display font-black">Billiard {table.name}</div>
          <button className="text-xs font-bold uppercase tracking-wider text-amber" onClick={() => setService(service === "dine-in" ? "takeout" : "dine-in")}>{service === "dine-in" ? "Dine in" : "Take out"} · change</button>
        </div>
        <Btn size="sm" onClick={() => setShowOrders(true)}><Receipt size={16} className="mr-1.5 inline -mt-0.5" />My orders</Btn>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav className="flex w-24 shrink-0 flex-col gap-2 overflow-y-auto border-r border-line bg-surface p-2">
          {["All", ...cats].map((c) => {
            const Ic = c === "All" ? LayoutGrid : catIcon(c);
            const on = !found && activeCat === c;
            return (
              <button key={c} onClick={() => { setCat(c); setQ(""); }} className={cx("flex min-h-[4.5rem] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-xs font-bold transition", on ? "bg-amber text-night shadow-[0_0_20px_rgba(245,165,36,.35)]" : "text-ink/75 hover:bg-surface2")}>
                <Ic size={26} strokeWidth={1.7} />{c}
              </button>
            );
          })}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="space-y-2 p-3 pb-0">
            {status}
            {calls}
            <div className="relative">
              <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
              <input aria-label="Search the menu" className={cx(inputCls, "pl-11")} placeholder="Search the menu" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            {sections.length === 0 && <p className="py-12 text-center text-mute">Nothing on the menu matches.</p>}
            {sections.map(({ c, items }) => (
              <section key={c} className="mb-5">
                <h2 className="mb-2 flex items-center gap-3 font-display text-xl font-black">{c}<span className="h-px flex-1 bg-line" /></h2>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3">
                  {items.map((m) => {
                    const n = cart[m.id]?.qty ?? 0;
                    const out = !!m.soldOut || (m.stock !== undefined && m.stock <= 0);
                    return (
                      <div key={m.id} className={cx("flex flex-col overflow-hidden rounded-3xl border-2 bg-surface transition", n ? "border-amber shadow-[0_0_24px_rgba(245,165,36,.25)]" : "border-line", out && "opacity-40")}>
                        {m.photo && (
                          <button disabled={out} aria-label={`Add ${m.name}`} onClick={() => change(m, 1)} className="block transition active:scale-95">
                            <FoodArt item={m} className="aspect-[4/3] w-full" />
                          </button>
                        )}
                        <div className="flex flex-1 flex-col gap-2 p-3.5">
                          <div className="flex-1 text-lg font-bold leading-snug">{m.name}</div>
                          <div className="num font-display text-2xl font-black text-amber">{out ? "Sold out" : peso(m.price).replace(".00", "")}</div>
                          {n ? (
                            <div className="flex items-center justify-between rounded-2xl bg-night p-1">
                              <button aria-label={`Remove one ${m.name}`} className="grid h-10 w-10 place-items-center rounded-xl bg-surface2" onClick={() => change(m, -1)}><Minus size={18} /></button>
                              <span className="num font-display text-xl font-black">{n}</span>
                              <button aria-label={`Add one more ${m.name}`} className="grid h-10 w-10 place-items-center rounded-xl bg-amber text-night" onClick={() => change(m, 1)}><Plus size={18} /></button>
                            </div>
                          ) : (
                            <button disabled={out} onClick={() => change(m, 1)} className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-amber font-bold text-night transition active:scale-95"><Plus size={18} />Add</button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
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
