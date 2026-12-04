"use client";
import { useMemo, useState } from "react";
import { ChefHat, ClipboardList, Plus, Receipt, Send, Check, UtensilsCrossed, Users, Flame, CircleCheck, ArrowRight, Wine, ShoppingBag, TabletSmartphone, Wallet } from "lucide-react";
import { actions, ordersFor, useDB, canTakePayment } from "@/lib/store";
import { fmtMins, fmtTime, peso, playedMs } from "@/lib/billing";
import { useUser } from "@/lib/useUser";
import type { DB, OrderItem } from "@/lib/types";
import { Btn, cx, inputCls, Modal, Stat, useNow } from "./ui";
import OrderPanel from "./OrderPanel";
import Checkout from "./Checkout";
import TableSheet from "./TableSheet";

interface Source {
  key: string;
  kind: "table" | "walkin";
  title: string;
  sub: string;
  items: OrderItem[];
  total: number;
  sessionId?: string;
  tabId?: string;
  tableId?: string;
}

function sources(d: DB, now: number): Source[] {
  const out: Source[] = [];
  for (const s of d.sessions.filter((x) => x.status !== "billed")) {
    const t = d.tables.find((x) => x.id === s.tableId);
    const items = ordersFor(d, { sessionId: s.id }).flatMap((o) => o.items).filter((i) => !i.voided);
    out.push({
      key: s.id, kind: "table", title: t?.name ?? "Table", tableId: s.tableId, sessionId: s.id,
      sub: `${s.customer ? s.customer + " · " : ""}playing ${fmtMins(Math.floor(playedMs(s, now) / 60000))}`,
      items, total: items.filter((i) => !i.billId).reduce((a, i) => a + i.price * i.qty, 0),
    });
  }
  for (const tab of d.tabs.filter((x) => x.status === "open")) {
    const items = ordersFor(d, { tabId: tab.id }).flatMap((o) => o.items).filter((i) => !i.voided);
    out.push({ key: tab.id, kind: "walkin", title: tab.name, tabId: tab.id, sub: tab.tableId ? `Tablet order, clock not started` : `Walk-in, opened ${fmtTime(tab.createdAt)}`, items, total: items.reduce((a, i) => a + i.price * i.qty, 0) });
  }
  return out;
}

/** Items still waiting on the bar/kitchen or on a waiter. Used for the nav badge. */
export function pendingCount(d: DB) {
  const live = new Set([...d.sessions.filter((s) => s.status !== "billed").map((s) => s.id), ...d.tabs.filter((t) => t.status === "open").map((t) => t.id)]);
  return d.orders
    .filter((o) => live.has((o.sessionId ?? o.tabId) as string))
    .flatMap((o) => o.items)
    .filter((i) => !i.voided && i.station !== "none" && (i.status === "preparing" || i.status === "ready")).length;
}

const PILL: Record<OrderItem["status"], [string, string]> = {
  new: ["Not sent", "bg-surface2 text-mute"],
  preparing: ["Preparing", "bg-amber/15 text-amber"],
  ready: ["Ready", "bg-ok/15 text-ok"],
  served: ["Served", "bg-surface2 text-mute"],
};

export default function Orders() {
  const d = useDB();
  const user = useUser();
  const now = useNow(15000);
  const [view, setView] = useState<"guests" | "queue">("guests");
  const [station, setStation] = useState<"all" | "bar" | "kitchen">("all");
  const [tableOpen, setTableOpen] = useState<{ id: string; view: "main" | "order" } | null>(null);
  const [tabOpen, setTabOpen] = useState<string | null>(null);
  const [payTab, setPayTab] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState("");
  const by = user?.name ?? "?";
  const canPay = canTakePayment(user);

  const srcs = useMemo(() => sources(d, now), [d, now]);
  const queueCount = pendingCount(d);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl">Orders</h1>
          <p className="text-sm text-mute max-sm:hidden">Food and drinks for tables and walk-in guests, and the bar and kitchen queue.</p>
        </div>
        <Btn v="primary" onClick={() => setNewOpen(true)}><Plus size={16} className="mr-1.5 inline -mt-0.5" />New walk-in order</Btn>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 max-sm:hidden lg:grid-cols-4">
        <Stat label="Guests ordering" value={String(srcs.filter((x) => x.items.length).length)} Icon={Users} />
        <Stat label="Being prepared" value={String(srcs.flatMap((x) => x.items).filter((i) => i.station !== "none" && i.status === "preparing").reduce((a, i) => a + i.qty, 0))} Icon={Flame} />
        <Stat label="Ready to serve" value={String(srcs.flatMap((x) => x.items).filter((i) => i.station !== "none" && i.status === "ready").reduce((a, i) => a + i.qty, 0))} Icon={CircleCheck} />
        <Stat label="Not yet paid" value={peso(srcs.reduce((a, x) => a + x.total, 0))} Icon={Wallet} accent />
      </div>

      <div className="mb-4 grid grid-cols-2 rounded-2xl bg-surface p-1 sm:mb-5 sm:inline-flex">
        {([["guests", "Guest orders", "Guests", Users, srcs.length], ["queue", "Bar and kitchen queue", "Kitchen", ChefHat, queueCount]] as const).map(([id, label, short, Ic, n]) => (
          <button key={id} onClick={() => setView(id)} className={cx("flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition", view === id ? "bg-amber text-night" : "text-mute hover:text-ink")}>
            <Ic size={17} className="max-sm:hidden" /><span className="sm:hidden">{short}</span><span className="max-sm:hidden">{label}</span>
            <span className={cx("num rounded-full px-2 py-0.5 text-xs", view === id ? "bg-night/20" : "bg-surface2")}>{n}</span>
          </button>
        ))}
      </div>

      {view === "guests" && (
        <>
          {srcs.length === 0 && (
            <div className="grid place-items-center rounded-3xl border border-dashed border-line py-20 text-center">
              <ClipboardList size={34} className="mb-3 text-mute" />
              <div className="font-display text-lg font-extrabold">No active guests</div>
              <p className="mt-1 max-w-sm text-sm text-mute">Start a table on the Floor, or open a walk-in order for someone who is only eating and drinking.</p>
            </div>
          )}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4">
            {srcs.map((s) => {
              const unsent = s.items.filter((i) => i.status === "new" && i.station !== "none");
              const ready = s.items.filter((i) => i.status === "ready");
              const target = { sessionId: s.sessionId, tabId: s.tabId };
              return (
                <section key={s.key} className={cx("flex flex-col rounded-3xl border bg-[linear-gradient(160deg,rgba(245,165,36,.08),transparent_40%)] bg-surface p-4 shadow-lg transition", ready.length ? "border-ok/60" : unsent.length ? "border-amber/60" : "border-line")}>
                  <header className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", s.kind === "table" ? "bg-amber/15 text-amber" : "bg-violet/15 text-violet")}>
                        {s.kind === "table" ? <span className="font-display text-lg font-black">{s.title.replace(/\D/g, "") || "T"}</span> : <Users size={20} />}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-display font-extrabold">{s.title}</div>
                        <div className="truncate text-xs text-mute">{s.sub}</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="num font-display text-xl font-black text-amber">{peso(s.total)}</div>
                      <div className="text-[11px] text-mute">orders to pay</div>
                    </div>
                  </header>

                  <ul className="my-3 flex-1 space-y-1.5">
                    {s.items.length === 0 && <li className="rounded-xl bg-night px-3 py-4 text-center text-sm text-mute">No food or drinks yet.</li>}
                    {s.items.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-2 rounded-xl bg-night px-3 py-2">
                        <span className="min-w-0 truncate text-sm"><b className="num">{i.qty}</b> <span className="text-mute">x</span> {i.name}
                          {i.service === "takeout" && <ShoppingBag size={13} aria-label="Take out" className="ml-1.5 inline -mt-0.5 text-violet" />}
                          {i.kiosk && <TabletSmartphone size={13} aria-label="Ordered on the table tablet" className="ml-1.5 inline -mt-0.5 text-mute" />}
                          {i.billId && <span className="ml-1.5 text-[11px] font-bold text-ok">PAID</span>}
                        </span>
                        {i.station !== "none" && <span className={cx("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold", PILL[i.status][1])}>{PILL[i.status][0]}</span>}
                      </li>
                    ))}
                  </ul>

                  <div className="grid gap-2">
                    {unsent.length > 0 && (
                      <Btn v="primary" size="sm" onClick={() => actions.sendAll(target)}><Send size={15} className="mr-1.5 inline -mt-0.5" />Send {unsent.reduce((a, i) => a + i.qty, 0)} to bar and kitchen</Btn>
                    )}
                    {ready.length > 0 && (
                      <Btn size="sm" className="bg-ok/15 text-ok hover:bg-ok/25" onClick={() => ready.forEach((i) => actions.setItemStatus(i.id, "served"))}><CircleCheck size={15} className="mr-1.5 inline -mt-0.5" />Mark {ready.reduce((a, i) => a + i.qty, 0)} ready items served</Btn>
                    )}
                    <div className={cx("grid gap-2", (s.kind === "table" || canPay) && "grid-cols-2")}>
                      <Btn size="sm" onClick={() => (s.kind === "table" ? setTableOpen({ id: s.tableId!, view: "order" }) : setTabOpen(s.tabId!))}><Plus size={15} className="mr-1 inline -mt-0.5" />Add items</Btn>
                      {s.kind === "table"
                        ? <Btn size="sm" v="ghost" onClick={() => setTableOpen({ id: s.tableId!, view: "main" })}>Open table<ArrowRight size={14} className="ml-1 inline -mt-0.5" /></Btn>
                        : canPay && <Btn size="sm" v="ghost" onClick={() => setPayTab(s.tabId!)}><Receipt size={15} className="mr-1.5 inline -mt-0.5" />Checkout</Btn>}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {view === "queue" && <Queue d={d} now={now} station={station} setStation={setStation} />}

      {newOpen && (
        <Modal title="New walk-in order" onClose={() => setNewOpen(false)}>
          <form onSubmit={(e) => { e.preventDefault(); const id = actions.openTab(by, name.trim()); setName(""); setNewOpen(false); setTabOpen(id); }} className="space-y-3">
            <p className="text-sm text-mute">For guests who are only ordering food and drinks, with no table time.</p>
            <input autoFocus className={inputCls} placeholder="Name or note, e.g. Bar seat 3" value={name} onChange={(e) => setName(e.target.value)} />
            <Btn v="primary" size="lg" type="submit" className="w-full">Start order</Btn>
          </form>
        </Modal>
      )}
      {tabOpen && (
        <Modal title={d.tabs.find((t) => t.id === tabOpen)?.name ?? "Walk-in order"} onClose={() => setTabOpen(null)} wide>
          <OrderPanel target={{ tabId: tabOpen }} />
          {canPay && <div className="mt-4 flex justify-end"><Btn v="primary" onClick={() => { setPayTab(tabOpen); setTabOpen(null); }}><Receipt size={16} className="mr-1.5 inline -mt-0.5" />Checkout</Btn></div>}
        </Modal>
      )}
      {payTab && <Checkout target={{ tabId: payTab }} onClose={() => setPayTab(null)} />}
      {tableOpen && <TableSheet tableId={tableOpen.id} startView={tableOpen.view} onClose={() => setTableOpen(null)} />}
    </div>
  );
}

function Queue({ d, now, station, setStation }: { d: DB; now: number; station: "all" | "bar" | "kitchen"; setStation: (s: "all" | "bar" | "kitchen") => void }) {
  const live = new Set([...d.sessions.filter((s) => s.status !== "billed").map((s) => s.id), ...d.tabs.filter((t) => t.status === "open").map((t) => t.id)]);
  const label = (o: { sessionId?: string; tabId?: string }) =>
    o.sessionId ? d.tables.find((t) => t.id === d.sessions.find((s) => s.id === o.sessionId)?.tableId)?.name ?? "Table" : d.tabs.find((t) => t.id === o.tabId)?.name ?? "Walk-in";

  type Ticket = { key: string; title: string; items: OrderItem[]; since: number; walkin: boolean };
  const build = (status: "preparing" | "ready"): Ticket[] => {
    const out: Ticket[] = [];
    for (const o of d.orders) {
      if (!live.has((o.sessionId ?? o.tabId) as string)) continue;
      const items = o.items.filter((i) => !i.voided && i.status === status && i.station !== "none" && (station === "all" || i.station === station));
      if (items.length) out.push({ key: o.id + status, title: label(o), items, since: Math.min(...items.map((i) => i.at)), walkin: !!o.tabId });
    }
    return out.sort((a, b) => a.since - b.since);
  };
  const cols = [
    { id: "preparing" as const, title: "To prepare", hint: "Sent by the floor, waiting for the bar or kitchen", Icon: Flame, next: "ready" as const, action: "Mark ready", tickets: build("preparing") },
    { id: "ready" as const, title: "Ready to serve", hint: "Finished, waiting to be taken to the guest", Icon: CircleCheck, next: "served" as const, action: "Mark served", tickets: build("ready") },
  ];

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {([["all", "All stations", UtensilsCrossed], ["bar", "Bar", Wine], ["kitchen", "Kitchen", ChefHat]] as const).map(([id, l, Ic]) => (
          <button key={id} onClick={() => setStation(id)} className={cx("flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition", station === id ? "bg-amber text-night" : "bg-surface text-mute hover:text-ink")}><Ic size={15} />{l}</button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {cols.map((c) => (
          <section key={c.id} className="rounded-3xl border border-line bg-surface p-4">
            <header className="mb-3 flex items-center gap-3">
              <span className={cx("grid h-10 w-10 place-items-center rounded-xl", c.id === "preparing" ? "bg-amber/15 text-amber" : "bg-ok/15 text-ok")}><c.Icon size={20} /></span>
              <div className="flex-1"><div className="font-display font-extrabold">{c.title}</div><div className="text-xs text-mute">{c.hint}</div></div>
              <span className="num rounded-full bg-surface2 px-3 py-1 text-sm font-bold">{c.tickets.length}</span>
            </header>
            <div className="space-y-3">
              {c.tickets.length === 0 && <div className="rounded-2xl bg-night py-10 text-center text-sm text-mute">Nothing waiting.</div>}
              {c.tickets.map((t) => {
                const mins = Math.max(0, Math.floor((now - t.since) / 60000));
                const urgent = c.id === "preparing" ? (mins >= 10 ? "bg-danger/15 text-danger" : mins >= 5 ? "bg-ember/15 text-ember" : "bg-ok/15 text-ok") : "bg-surface2 text-mute";
                return (
                  <article key={t.key} className="overflow-hidden rounded-2xl border border-line bg-night">
                    <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                      <div className="flex items-center gap-2 font-display text-lg font-extrabold">{t.title}{t.walkin && !t.title.startsWith("Table") && <span className="rounded-full bg-violet/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet">Walk-in</span>}</div>
                      <span className={cx("num rounded-full px-2.5 py-1 text-xs font-bold", urgent)}>{mins < 1 ? "Just now" : `${mins} min`}</span>
                    </header>
                    <ul className="divide-y divide-line/60 px-4">
                      {t.items.map((i) => (
                        <li key={i.id} className="flex items-center gap-3 py-2.5">
                          <span className="num grid h-8 min-w-8 place-items-center rounded-lg bg-surface2 text-base font-black">{i.qty}</span>
                          <div className="min-w-0 flex-1"><div className="truncate font-semibold">{i.name}{i.service === "takeout" && <span className="ml-2 rounded-full bg-violet/20 px-2 py-0.5 text-[10px] font-bold uppercase text-violet">Take out</span>}</div>{i.note && <div className="truncate text-xs text-ember">{i.note}</div>}</div>
                          <span className="flex items-center gap-1 text-xs text-mute">{i.station === "bar" ? <Wine size={13} /> : <ChefHat size={13} />}{i.station === "bar" ? "Bar" : "Kitchen"}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="p-3">
                      <Btn v={c.id === "preparing" ? "primary" : "soft"} className={cx("w-full", c.id === "ready" && "bg-ok/15 text-ok hover:bg-ok/25")} onClick={() => t.items.forEach((i) => actions.setItemStatus(i.id, c.next))}>
                        <Check size={17} className="mr-2 inline -mt-0.5" />{c.action}
                      </Btn>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
