"use client";
import { FEATURES } from "@/lib/features";
import { useMemo, useState } from "react";
import { ChevronDown, Clock, Search, UserRound, Users, Table2, Hourglass, Infinity as Inf } from "lucide-react";
import { useDB, ordersFor, computeCharges } from "@/lib/store";
import { fmtMins, fmtTime, peso, playedMs, timeCharge } from "@/lib/billing";
import { nowMs } from "@/lib/clock";
import { methodLabel } from "@/lib/payments";
import type { Bill, DB, Session } from "@/lib/types";
import { Card, Chip, cx, Empty, inputCls, PageHeader, Segmented, Stat } from "./ui";
import { PoolBall } from "./Floor";
import PoolTable from "./PoolTable";

const DAY = 86400000;
const sod = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();
type Range = "today" | "7d" | "30d" | "all";
type View = "sessions" | "tables" | "customers";

interface Row {
  s: Session;
  table: string;
  tableNo: number;
  minutes: number;
  bill?: Bill;
  total: number;
  live: boolean;
}

function rowsOf(d: DB, now: number): Row[] {
  return d.sessions.map((s) => {
    const t = d.tables.find((x) => x.id === s.tableId);
    const bills = d.bills.filter((b) => b.sessionId === s.id); // newest first
    const bill = bills[0];
    const live = s.status !== "billed";
    const total = bills.reduce((a, b) => a + b.total, 0) + (live ? computeCharges(d, { sessionId: s.id }, now).subtotal : 0);
    return { s, table: t?.name ?? "Table", tableNo: t?.number ?? 0, minutes: Math.round(playedMs(s, now) / 60000), bill, total, live };
  }).sort((a, b) => b.s.startedAt - a.s.startedAt);
}

export default function History() {
  const d = useDB();
  const now = nowMs();
  const [view, setView] = useState<View>("sessions");
  const [range, setRange] = useState<Range>("30d");
  const [tableId, setTableId] = useState<string>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const from = range === "all" ? 0 : range === "today" ? sod(now) : sod(now) - (range === "7d" ? 6 : 29) * DAY;
  const all = useMemo(() => rowsOf(d, now), [d, now]);
  const inRange = all.filter((r) => r.s.startedAt >= from);
  const rows = inRange.filter((r) => (tableId === "all" || r.s.tableId === tableId) && (!q || r.s.customer.toLowerCase().includes(q.toLowerCase())));

  const hours = rows.reduce((a, r) => a + r.minutes, 0) / 60;
  const named = new Set(rows.filter((r) => r.s.customer.trim()).map((r) => r.s.customer.trim().toLowerCase())).size;
  const walkins = rows.filter((r) => !r.s.customer.trim()).length;
  const avg = rows.length ? Math.round((hours * 60) / rows.length) : 0;

  const byTable = d.tables.map((t) => {
    const rs = inRange.filter((r) => r.s.tableId === t.id);
    return { t, sessions: rs.length, minutes: rs.reduce((a, r) => a + r.minutes, 0), revenue: rs.reduce((a, r) => a + r.total, 0), customers: new Set(rs.map((r) => r.s.customer.trim().toLowerCase()).filter(Boolean)).size };
  });
  const topTable = [...byTable].sort((a, b) => b.revenue - a.revenue)[0];

  const customers = useMemo(() => {
    const m = new Map<string, { name: string; visits: number; spend: number; minutes: number; last: number; tables: Set<number> }>();
    for (const r of inRange) {
      const name = r.s.customer.trim();
      if (!name) continue;
      const k = name.toLowerCase();
      const e = m.get(k) ?? { name, visits: 0, spend: 0, minutes: 0, last: 0, tables: new Set<number>() };
      e.visits++; e.spend += r.total; e.minutes += r.minutes; e.last = Math.max(e.last, r.s.startedAt); e.tables.add(r.tableNo);
      m.set(k, e);
    }
    return [...m.values()].filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.spend - a.spend);
  }, [inRange, q]);

  const day = (t: number) => new Date(t).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" });
  let lastDay = "";

  return (
    <div>
      <PageHeader title="History" sub="Every table session: who played, for how long, and what they paid.">
        <Segmented value={range} onChange={setRange} options={[{ id: "today", label: "Today" }, { id: "7d", label: "7 days" }, { id: "30d", label: "30 days" }, { id: "all", label: "All" }]} />
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Sessions" value={String(rows.length)} Icon={Table2} accent hint={`${Math.round(hours * 10) / 10} hours played`} />
        <Stat label="Named customers" value={String(named)} Icon={UserRound} hint={`${walkins} without a name`} />
        <Stat label="Average session" value={avg ? fmtMins(avg) : "n/a"} Icon={Clock} hint="Per table session" />
        <Stat label="Busiest table" value={topTable && topTable.sessions ? topTable.t.name : "n/a"} Icon={Users} hint={topTable && topTable.sessions ? `${topTable.sessions} sessions, ${peso(topTable.revenue)}` : undefined} />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Segmented value={view} onChange={setView} options={[{ id: "sessions", label: "Sessions" }, { id: "tables", label: "By table" }, { id: "customers", label: "Customers" }]} />
        <div className="relative max-sm:w-full"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className={cx(inputCls, "min-h-10 w-52 py-1 pl-9 max-sm:w-full")} placeholder="Search customer name" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>

      {view !== "customers" && (
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 max-sm:[scrollbar-width:none]">
          <button onClick={() => setTableId("all")} className={cx("min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition", tableId === "all" ? "bg-amber text-night" : "bg-surface text-mute hover:text-ink")}>All tables</button>
          {d.tables.map((t) => (
            <button key={t.id} onClick={() => setTableId(t.id)} className={cx("num min-h-10 min-w-10 shrink-0 rounded-full px-3 text-sm font-bold transition", tableId === t.id ? "bg-amber text-night" : "bg-surface text-mute hover:text-ink")}>{t.number}</button>
          ))}
        </div>
      )}

      {view === "tables" && (() => {
        const list = byTable.filter((x) => tableId === "all" || x.t.id === tableId);
        const money = byTable.reduce((sum, x) => sum + x.revenue, 0);
        const best = Math.max(0, ...byTable.map((x) => x.revenue));
        return (
          <>
            <p className="mt-4 text-sm text-mute">What each table earned in this period. Tap a table to see every game played on it.</p>
            <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-4">
              {list.map((x) => {
                const share = money ? Math.round((x.revenue / money) * 100) : 0;
                const top = best > 0 && x.revenue === best;
                return (
                  <button key={x.t.id} onClick={() => { setTableId(x.t.id); setView("sessions"); }} className={cx("rounded-3xl border bg-surface p-4 text-left transition hover:border-amber", top ? "border-amber/60 glow" : "border-line", !x.sessions && "opacity-70")}>
                    <div className="flex items-center gap-3">
                      <PoolBall n={x.t.number} className="h-11 w-11" />
                      <span className="min-w-0 flex-1 font-display text-lg font-black">{x.t.name}</span>
                      {top && <Chip tone="amber">Top earner</Chip>}
                      {!x.sessions && <Chip>Not used</Chip>}
                    </div>
                    <PoolTable n={x.t.number} state={x.sessions ? "playing" : "available"} className="mx-auto my-3 h-24 w-full" />
                    <div className="text-xs font-bold text-mute">Money earned</div>
                    <div className="num font-display text-2xl font-black text-amber">{peso(x.revenue)}</div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-night"><div className="h-full rounded-full bg-amber" style={{ width: `${share}%` }} /></div>
                    <div className="mt-1 text-xs text-mute">{share}% of all table sales</div>
                    <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm">
                      <div className="flex justify-between"><dt className="text-mute">Games played</dt><dd className="num font-bold">{x.sessions}</dd></div>
                      <div className="flex justify-between"><dt className="text-mute">Time in use</dt><dd className="num font-bold">{x.minutes ? fmtMins(x.minutes) : "None"}</dd></div>
                      <div className="flex justify-between"><dt className="text-mute">Average game</dt><dd className="num font-bold">{x.sessions ? fmtMins(Math.round(x.minutes / x.sessions)) : "None"}</dd></div>
                    </dl>
                  </button>
                );
              })}
            </div>
          </>
        );
      })()}

      {view === "customers" && (
        <Card className="mt-4" title="Customers" hint="Guests whose name was entered when the table started. Use the same spelling to group visits.">
          {customers.length === 0 ? <Empty Icon={UserRound} title="No named customers yet" hint="Type a name in the Customer field when you start a table and they will appear here." /> : (
            <ul className="divide-y divide-line/70">
              {customers.map((c, i) => (
                <li key={c.name} className="flex items-center gap-3 py-3">
                  <span className="num grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface2 text-sm font-bold text-mute">{i + 1}</span>
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">{c.name}</div><div className="text-xs text-mute">{c.visits} {c.visits === 1 ? "visit" : "visits"} · {fmtMins(c.minutes)} played · tables {[...c.tables].sort((a, b) => a - b).join(", ")} · last {new Date(c.last).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}</div></div>
                  <span className="num font-display text-lg font-black text-amber">{peso(c.spend)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {view === "sessions" && (
        <Card className="mt-4" title="Sessions" hint={`${rows.length} found`}>
          {rows.length === 0 ? <Empty Icon={Table2} title="No sessions here" hint="Sessions appear as soon as a table is started. Try a longer range or a different table." /> : (
            <ul>
              {rows.slice(0, 150).map((r) => {
                const dl = day(r.s.startedAt);
                const head = dl !== lastDay ? dl : null;
                lastDay = dl;
                const isOpen = open === r.s.id;
                const items = ordersFor(d, { sessionId: r.s.id }).flatMap((o) => o.items).filter((i) => !i.voided).map((i) => ({ label: i.name, qty: i.qty, amount: i.price * i.qty }));
                return (
                  <li key={r.s.id}>
                    {head && <div className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-[.14em] text-mute first:mt-0">{head}</div>}
                    <button onClick={() => setOpen(isOpen ? null : r.s.id)} className="flex w-full items-center gap-2.5 rounded-2xl py-2.5 text-left transition hover:bg-surface2/50 sm:gap-3">
                      <span className="num grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface2 font-display font-black sm:h-11 sm:w-11 sm:text-lg">{r.tableNo}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2"><span className="truncate font-semibold">{r.s.customer.trim() || "Walk-in guest"}</span>{r.live && <span className="max-sm:hidden"><Chip tone="amber">In progress</Chip></span>}</div>
                        <div className="truncate text-xs text-mute">{r.live && <b className="text-amber sm:hidden">Now · </b>}{fmtTime(r.s.startedAt)} to {r.s.endedAt ? fmtTime(r.s.endedAt) : "now"}<span className="max-sm:hidden"> · {fmtMins(r.minutes)}</span></div>
                      </div>
                      <span className="hidden items-center gap-1 text-xs text-mute sm:flex">{r.s.mode === "prepaid" ? <><Hourglass size={14} />Prepaid {fmtMins(r.s.prepaidMins)}</> : <><Inf size={14} />Open time</>}</span>
                      <span className="num shrink-0 text-right font-display font-black text-amber sm:min-w-32 sm:text-lg">{peso(r.total).replace(".00", "")}</span>
                      <ChevronDown size={18} className={cx("shrink-0 text-mute transition", isOpen && "rotate-180")} />
                    </button>
                    {isOpen && (
                      <div className="mb-2 rounded-2xl bg-night p-3 text-sm sm:ml-14 sm:p-4">
                        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                          <div className="flex justify-between"><span className="text-mute">Table</span><span>{r.table} ({d.tables.find((t) => t.id === r.s.tableId)?.group})</span></div>
                          <div className="flex justify-between"><span className="text-mute">Rate</span><span className="num">{peso(r.s.plan.hourlyRate).replace(".00", "")}/hr, {r.s.plan.name}</span></div>
                          <div className="flex justify-between"><span className="text-mute">Started</span><span className="num">{fmtTime(r.s.startedAt)}</span></div>
                          <div className="flex justify-between"><span className="text-mute">Billable time</span><span className="num">{fmtMins(timeCharge(r.s, now).minutes)}</span></div>
                          {r.bill && <div className="flex justify-between"><span className="text-mute">Bill</span><span className="num">#{r.bill.no} by {r.bill.cashier}</span></div>}
                          {r.bill && <div className="flex justify-between"><span className="text-mute">Paid with</span><span>{r.bill.payments.map((p) => methodLabel(p.method)).join(" + ")}</span></div>}
                        </div>
                        {r.s.pauses.length > 0 && <div className="mt-2 text-xs text-mute">Paused: {r.s.pauses.map((p) => `${fmtTime(p.from)}${p.to ? " to " + fmtTime(p.to) : ""} (${p.reason || "no reason"})`).join(", ")}</div>}
                        {FEATURES.orders && (
                        <div className="mt-3 border-t border-line pt-2">
                          <div className="mb-1 text-[11px] font-bold uppercase tracking-[.14em] text-mute">Food and drinks</div>
                          {items.length === 0 ? <div className="text-mute">None ordered.</div> : items.map((l, i) => <div key={i} className="flex justify-between py-0.5"><span>{l.qty > 1 ? `${l.qty} x ` : ""}{l.label}</span><span className="num">{peso(l.amount)}</span></div>)}
                        </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
