"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ChefHat, Flame, ShoppingBag, Wine } from "lucide-react";
import { actions, useDB } from "@/lib/store";
import { fmtTime } from "@/lib/billing";
import type { OrderItem } from "@/lib/types";
import { beep, cx, useNow } from "./ui";

type Station = "kitchen" | "bar";
interface Ticket { key: string; title: string; since: number; items: OrderItem[] }

/**
 * Big order tickets for the people who make the food (kitchen) or pour the drinks (bar).
 * Tap an item when it is ready; tap it again once it has been taken to the table.
 */
export default function StationBoard({ start = "kitchen" }: { start?: Station }) {
  const d = useDB();
  const now = useNow(1000);
  const [station, setStation] = useState<Station>(start);
  useEffect(() => setStation(start), [start]);

  const openSessions = new Map(d.sessions.filter((s) => s.status !== "billed").map((s) => [s.id, s]));
  const openTabs = new Map(d.tabs.filter((t) => t.status === "open").map((t) => [t.id, t]));
  const tickets = (st: Station): Ticket[] =>
    d.orders.flatMap((o) => {
      const s = o.sessionId ? openSessions.get(o.sessionId) : undefined;
      const tab = o.tabId ? openTabs.get(o.tabId) : undefined;
      // an order paid before it was made still has to be made: it stays up for a few hours
      const items = o.items.filter((i) => !i.voided && i.station === st && (i.status === "preparing" || i.status === "ready") && (s || tab || (i.billId && now - i.at < 3 * 3_600_000)));
      if (!items.length) return [];
      const table = s ? d.tables.find((t) => t.id === s.tableId)?.name : undefined;
      const bill = d.bills.find((b) => b.sessionId === o.sessionId || b.tabId === o.tabId);
      return [{ key: o.id, title: table ?? tab?.name ?? bill?.tableLabel ?? "Order", since: Math.min(...items.map((i) => i.at)), items }];
    }).sort((a, b) => a.since - b.since);

  const list = tickets(station);
  const counts = { kitchen: tickets("kitchen").flatMap((t) => t.items).filter((i) => i.status === "preparing").length, bar: tickets("bar").flatMap((t) => t.items).filter((i) => i.status === "preparing").length };

  // a new item for this station makes a sound
  const known = useRef<Set<string> | null>(null);
  const fresh = list.flatMap((t) => t.items).filter((i) => i.status === "preparing").map((i) => i.id).join(",");
  useEffect(() => {
    const ids = fresh ? fresh.split(",") : [];
    const first = known.current === null;
    const set = (known.current ??= new Set());
    const added = ids.filter((id) => !set.has(id));
    added.forEach((id) => set.add(id));
    if (!first && added.length && d.settings.soundOn) beep(3);
  }, [fresh, d.settings.soundOn]);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        {([["kitchen", "Food", ChefHat], ["bar", "Drinks", Wine]] as const).map(([id, label, Ic]) => (
          <button key={id} onClick={() => setStation(id)} className={cx("flex min-h-14 items-center gap-2.5 rounded-2xl px-6 font-display text-xl font-black transition", station === id ? "bg-amber text-night" : "bg-surface text-mute hover:text-ink")}>
            <Ic size={24} />{label}
            <span className={cx("num rounded-full px-2.5 py-0.5 text-base", station === id ? "bg-night/20" : counts[id] ? "bg-ember text-white" : "bg-surface2")}>{counts[id]}</span>
          </button>
        ))}
        <span className="num ml-auto font-display text-2xl font-black">{fmtTime(now)}</span>
      </div>

      {list.length === 0 ? (
        <div className="grid place-items-center rounded-3xl border border-dashed border-line py-24 text-center">
          {station === "kitchen" ? <ChefHat size={48} className="mb-3 text-mute" /> : <Wine size={48} className="mb-3 text-mute" />}
          <div className="font-display text-2xl font-black">No orders</div>
          <p className="mt-1 text-mute">New {station === "kitchen" ? "food" : "drink"} orders appear here with a sound.</p>
        </div>
      ) : (
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {list.map((t) => {
            const mins = Math.max(0, Math.floor((now - t.since) / 60000));
            const allReady = t.items.every((i) => i.status === "ready");
            const head = allReady ? "bg-ok text-night" : mins >= 10 ? "bg-danger text-white" : mins >= 5 ? "bg-ember text-white" : "bg-amber text-night";
            return (
              <article key={t.key} className="overflow-hidden rounded-3xl border border-line bg-surface">
                <header className={cx("flex items-center justify-between px-4 py-3", head)}>
                  <span className="font-display text-2xl font-black">{t.title}</span>
                  <span className="num text-sm font-black">{allReady ? "READY" : mins < 1 ? "NEW" : `${mins} MIN`}</span>
                </header>
                <ul className="divide-y divide-line">
                  {t.items.map((i) => (
                    <li key={i.id}>
                      <button className="flex w-full items-center gap-3 px-4 py-3 text-left transition active:bg-surface2" onClick={() => actions.setItemStatus(i.id, i.status === "preparing" ? "ready" : "served")}>
                        <span className="num grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-night font-display text-2xl font-black">{i.qty}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-lg font-bold leading-tight">{i.name}</span>
                          {i.note && <span className="block font-bold text-ember">{i.note}</span>}
                          {i.service === "takeout" && <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-black uppercase text-violet"><ShoppingBag size={12} />Take out</span>}
                        </span>
                        <span className={cx("shrink-0 rounded-xl px-3 py-2 text-xs font-black", i.status === "ready" ? "bg-ok/20 text-ok" : "bg-surface2")}>{i.status === "ready" ? "Served?" : "Ready?"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="p-3">
                  <button className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-surface2 font-bold transition hover:bg-line" onClick={() => t.items.forEach((i) => actions.setItemStatus(i.id, allReady ? "served" : "ready"))}>
                    {allReady ? <Check size={18} /> : <Flame size={18} />}{allReady ? "All served" : "All ready"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
