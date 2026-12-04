"use client";
import { FEATURES } from "@/lib/features";
import { useMemo, useState } from "react";
import { Banknote, CalendarDays, ChevronLeft, ChevronRight, CreditCard, Download, Receipt, Smartphone, Table2, TrendingUp, UtensilsCrossed, Wallet } from "lucide-react";
import { useDB, shiftReport } from "@/lib/store";
import { fmtMins, fmtTime, peso, playedMs } from "@/lib/billing";
import { nowMs } from "@/lib/clock";
import type { Bill } from "@/lib/types";
import { Btn, Card, Chip, cx, downloadCsv, Empty, PageHeader, Stat } from "./ui";
import { Donut } from "./Dashboard";

const DAY = 86400000;
const sod = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();
const key = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const short = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(".0", "")}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(".0", "")}k` : String(Math.round(n)));
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const COLORS = { cash: "#f5a524", gcash: "#3b9be8", card: "#8e6bd8" };

export default function DailyReports() {
  const d = useDB();
  const today = sod(nowMs());
  const [month, setMonth] = useState(() => { const t = new Date(today); return new Date(t.getFullYear(), t.getMonth(), 1).getTime(); });
  const [sel, setSel] = useState(today);

  // bills grouped by local day
  const byDay = useMemo(() => {
    const m = new Map<string, Bill[]>();
    for (const b of d.bills) { const k = key(b.at); (m.get(k) ?? m.set(k, []).get(k)!).push(b); }
    return m;
  }, [d.bills]);
  const dayTotal = (t: number) => (byDay.get(key(t)) ?? []).reduce((a, b) => a + b.total, 0);

  const first = new Date(month);
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const lead = first.getDay();
  const cells = Array.from({ length: Math.ceil((lead + daysInMonth) / 7) * 7 }, (_, i) => {
    const n = i - lead + 1;
    return n >= 1 && n <= daysInMonth ? new Date(first.getFullYear(), first.getMonth(), n).getTime() : null;
  });
  const monthDays = cells.filter((c): c is number => c !== null);
  const totals = monthDays.map((t) => ({ t, v: dayTotal(t), n: (byDay.get(key(t)) ?? []).length }));
  const monthSales = totals.reduce((a, x) => a + x.v, 0);
  const monthBills = totals.reduce((a, x) => a + x.n, 0);
  const openDays = totals.filter((x) => x.n > 0).length;
  const best = [...totals].sort((a, b) => b.v - a.v)[0];
  const max = Math.max(1, ...totals.map((x) => x.v));

  const goMonth = (delta: number) => { const t = new Date(month); setMonth(new Date(t.getFullYear(), t.getMonth() + delta, 1).getTime()); };
  const pick = (t: number) => { setSel(t); };
  const stepDay = (delta: number) => { const t = sel + delta * DAY; setSel(t); const dt = new Date(t); setMonth(new Date(dt.getFullYear(), dt.getMonth(), 1).getTime()); };

  // ---- selected day report ----
  const bills = (byDay.get(key(sel)) ?? []).slice().sort((a, b) => a.at - b.at);
  const sales = bills.reduce((a, b) => a + b.total, 0);
  const timeSales = bills.reduce((a, b) => a + b.timeCharge, 0);
  const itemSales = bills.reduce((a, b) => a + b.itemsTotal, 0);
  const discounts = bills.reduce((a, b) => a + b.discount, 0);
  const pay = { cash: 0, gcash: 0, card: 0 };
  for (const b of bills) for (const p of b.payments) pay[p.method] += p.amount;
  const payTotal = pay.cash + pay.gcash + pay.card;
  const prevSales = dayTotal(sel - DAY);
  const delta = prevSales > 0 ? ((sales - prevSales) / prevSales) * 100 : null;

  const hourly = Array.from({ length: 24 }, (_, h) => bills.filter((b) => new Date(b.at).getHours() === h).reduce((a, b) => a + b.total, 0));
  const hmax = Math.max(1, ...hourly);
  const firstH = Math.max(0, Math.min(...hourly.map((v, h) => (v > 0 ? h : 24)), 12) - 1);
  const lastH = Math.min(23, Math.max(...hourly.map((v, h) => (v > 0 ? h : -1)), 22) + 1);

  // sessions belong to the day they were paid (or started, if still unpaid), so late-night games are not split
  const paidIds = new Set(bills.map((b) => b.sessionId).filter(Boolean));
  const sessions = d.sessions.filter((s) => paidIds.has(s.id) || (s.status !== "billed" && key(s.startedAt) === key(sel)));
  const tableRows = d.tables.map((t) => {
    const ss = sessions.filter((s) => s.tableId === t.id);
    const rev = bills.filter((b) => ss.some((s) => s.id === b.sessionId)).reduce((a, b) => a + b.total, 0);
    return { t, n: ss.length, mins: ss.reduce((a, s) => a + playedMs(s, nowMs()) / 60000, 0), rev };
  }).filter((r) => r.n > 0).sort((a, b) => b.rev - a.rev);

  const items = new Map<string, { qty: number; amt: number }>();
  for (const b of bills) for (const l of b.lines) if (!l.label.startsWith("Table time")) { const e = items.get(l.label) ?? { qty: 0, amt: 0 }; e.qty += l.qty; e.amt += l.amount; items.set(l.label, e); }
  const top = [...items.entries()].sort((a, b) => b[1].amt - a[1].amt).slice(0, 6);

  const shifts = d.shifts.filter((s) => key(s.openedAt) === key(sel));
  const label = new Date(sel).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  const exportDay = () => downloadCsv(`daily-report-${key(sel)}.csv`, [
    ["Daily report", label], [],
    ["Net sales", sales], ["Table time", timeSales], ["Food and drinks", itemSales], ["Discounts", discounts], ["Cash", pay.cash], ["GCash", pay.gcash], ["Card", pay.card], [],
    ["Bill no", "Time", "Table or guest", "Table time", "Food and drinks", "Discount", "Total", "Payment", "Cashier"],
    ...bills.map((b) => [b.no, fmtTime(b.at), b.tableLabel, b.timeCharge, b.itemsTotal, b.discount, b.total, b.payments.map((p) => `${p.method} ${p.amount}`).join(" + "), b.cashier]),
  ]);
  const exportMonth = () => downloadCsv(`monthly-report-${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}.csv`, [
    ["Date", "Bills", "Sales"],
    ...totals.map((x) => [key(x.t), x.n, x.v]), [], ["Total", monthBills, monthSales],
  ]);

  return (
    <div>
      <PageHeader title="Daily reports" sub="Pick a day on the calendar to see everything that happened.">
        <Btn size="sm" onClick={exportMonth}><Download size={15} className="mr-1.5 inline -mt-0.5" />Month CSV</Btn>
      </PageHeader>

      <div className="space-y-6">
        {/* ---------------- calendar ---------------- */}
        <div className="space-y-4">
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <button aria-label="Previous month" className="grid h-10 w-10 place-items-center rounded-xl bg-surface2 transition hover:bg-line" onClick={() => goMonth(-1)}><ChevronLeft size={18} /></button>
              <div className="text-center">
                <div className="font-display text-lg font-black">{first.toLocaleDateString("en-PH", { month: "long", year: "numeric" })}</div>
                <button className="text-xs font-semibold text-amber hover:underline" onClick={() => { setSel(today); const t = new Date(today); setMonth(new Date(t.getFullYear(), t.getMonth(), 1).getTime()); }}>Go to today</button>
              </div>
              <button aria-label="Next month" className="grid h-10 w-10 place-items-center rounded-xl bg-surface2 transition hover:bg-line" onClick={() => goMonth(1)}><ChevronRight size={18} /></button>
            </div>
            <div className="grid grid-cols-7 gap-1.5 md:gap-2.5">
              {DOW.map((w) => <div key={w} className="pb-1 text-center text-[11px] font-bold uppercase tracking-wider text-mute">{w}</div>)}
              {cells.map((t, i) => {
                if (t === null) return <div key={i} />;
                const v = dayTotal(t);
                const n = (byDay.get(key(t)) ?? []).length;
                const isSel = key(t) === key(sel);
                const isToday = t === today;
                return (
                  <button
                    key={i}
                    onClick={() => pick(t)}
                    aria-label={`${new Date(t).toDateString()}, ${peso(v)}`}
                    className={cx("relative flex min-h-[4.5rem] flex-col items-start justify-between rounded-2xl border p-2 text-left transition md:min-h-[6.5rem] md:p-3", isSel ? "border-amber ring-2 ring-amber/40" : "border-transparent hover:border-line", t > today && "opacity-50")}
                    style={{ background: v > 0 ? `rgba(245,165,36,${0.1 + (v / max) * 0.45})` : "#1c1c1f" }}
                  >
                    <span className={cx("num text-sm font-bold md:text-base", isToday ? "grid h-7 w-7 place-items-center rounded-full bg-amber text-night" : "text-ink/90")}>{new Date(t).getDate()}</span>
                    <span className="num font-display text-xs font-black leading-none md:text-xl">{v > 0 ? "₱" + short(v) : ""}</span>
                    <span className="text-[10px] leading-none text-ink/60 md:text-xs">{n > 0 ? `${n} bill${n > 1 ? "s" : ""}` : ""}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-2 text-[11px] text-mute"><span>Less</span>{[0.15, 0.3, 0.45, 0.6].map((o) => <span key={o} className="h-3 w-6 rounded" style={{ background: `rgba(245,165,36,${o})` }} />)}<span>More sales</span></div>
          </Card>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Month sales" value={peso(monthSales)} accent Icon={TrendingUp} hint={`${monthBills} bills`} />
            <Stat label="Days open" value={String(openDays)} Icon={CalendarDays} hint={openDays ? `Avg ${peso(monthSales / openDays)} per day` : undefined} />
            <div><Stat label="Best day" value={best && best.v > 0 ? peso(best.v) : "n/a"} Icon={Receipt} hint={best && best.v > 0 ? new Date(best.t).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" }) : "No sales this month yet"} /></div>
          </div>
        </div>

        {/* ---------------- day report ---------------- */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button aria-label="Previous day" className="grid h-10 w-10 place-items-center rounded-xl bg-surface transition hover:bg-surface2" onClick={() => stepDay(-1)}><ChevronLeft size={18} /></button>
              <div><div className="font-display text-xl font-black leading-tight">{label}</div>{sel === today && <Chip tone="amber">Today</Chip>}</div>
              <button aria-label="Next day" className="grid h-10 w-10 place-items-center rounded-xl bg-surface transition hover:bg-surface2" onClick={() => stepDay(1)}><ChevronRight size={18} /></button>
            </div>
            <Btn size="sm" onClick={exportDay} disabled={bills.length === 0 && sessions.length === 0}><Download size={15} className="mr-1.5 inline -mt-0.5" />Export day CSV</Btn>
          </div>

          {bills.length === 0 && sessions.length === 0 ? (
            <Card><Empty Icon={CalendarDays} title="Nothing recorded this day" hint="Pick another date on the calendar. Days with sales are shaded." /></Card>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Stat label="Net sales" value={peso(sales)} accent Icon={Receipt} hint={delta === null ? "No previous day to compare" : <span className={delta >= 0 ? "font-semibold text-ok" : "font-semibold text-danger"}>{delta >= 0 ? "Up" : "Down"} {Math.abs(delta).toFixed(0)}% vs the day before</span>} />
                <Stat label="Bills" value={String(bills.length)} Icon={Receipt} hint={`Avg ${peso(bills.length ? sales / bills.length : 0)}`} />
                <Stat label="Table time" value={peso(timeSales)} Icon={Table2} hint={`${sessions.length} sessions`} />
                {FEATURES.orders
                  ? <Stat label="Food and drinks" value={peso(itemSales)} Icon={UtensilsCrossed} hint={discounts > 0 ? `${peso(discounts)} in discounts` : undefined} />
                  : <Stat label="Discounts given" value={peso(discounts)} Icon={Receipt} />}
              </div>

              <div className="grid gap-4 lg:grid-cols-5">
                <Card className="lg:col-span-3" title="Sales by hour">
                  <div className="flex h-36 items-end gap-1">
                    {hourly.slice(firstH, lastH + 1).map((v, i) => {
                      const h = firstH + i;
                      return (
                        <div key={h} className="group relative flex h-full flex-1 flex-col justify-end" title={`${h % 12 || 12}${h < 12 ? " AM" : " PM"}: ${peso(v)}`}>
                          <div className="w-full rounded-t bg-amber transition group-hover:bg-[#ffc65c]" style={{ height: `${(v / hmax) * 100}%`, minHeight: v > 0 ? 3 : 1, opacity: v > 0 ? 1 : 0.25 }} />
                          <span className="mt-1 text-center text-[10px] text-mute">{h % 12 || 12}{h < 12 ? "a" : "p"}</span>
                        </div>
                      );
                    })}
                  </div>
                </Card>
                <Card className="lg:col-span-2" title="Payments">
                  <div className="flex flex-wrap items-center gap-4">
                    <Donut parts={[["Cash", pay.cash, COLORS.cash], ["GCash", pay.gcash, COLORS.gcash], ["Card", pay.card, COLORS.card]]} total={payTotal} />
                    <ul className="min-w-[10rem] flex-1 space-y-2 text-sm">
                      {([["Cash", pay.cash, Banknote, COLORS.cash], ["GCash", pay.gcash, Smartphone, COLORS.gcash], ["Card", pay.card, CreditCard, COLORS.card]] as const).map(([n, v, I, c]) => (
                        <li key={n} className="flex items-center justify-between gap-2"><span className="inline-flex items-center gap-2"><I size={15} style={{ color: c }} />{n}</span><span className="num font-semibold">{peso(v)}</span></li>
                      ))}
                    </ul>
                  </div>
                </Card>
              </div>

              <div className={cx("grid gap-4", FEATURES.orders && "lg:grid-cols-2")}>
                <Card title="Tables used">
                  {tableRows.length === 0 ? <p className="text-sm text-mute">No table sessions.</p> : (
                    <ul className="space-y-2.5">
                      {tableRows.map((r) => (
                        <li key={r.t.id} className="flex items-center gap-3">
                          <span className="num grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface2 font-bold">{r.t.number}</span>
                          <div className="min-w-0 flex-1 text-sm"><div className="font-semibold">{r.n} {r.n === 1 ? "session" : "sessions"}</div><div className="text-xs text-mute">{fmtMins(Math.round(r.mins))} played</div></div>
                          <span className="num font-bold text-amber">{peso(r.rev)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                {FEATURES.orders && (
                <Card title="Top sellers">
                  {top.length === 0 ? <p className="text-sm text-mute">No food or drinks sold.</p> : (
                    <ul className="space-y-2.5">
                      {top.map(([n, v]) => (
                        <li key={n}><div className="flex justify-between text-sm"><span className="truncate pr-2">{n}</span><span className="num shrink-0 text-mute">{v.qty} · <b className="text-ink">{peso(v.amt)}</b></span></div>
                          <div className="mt-1 h-1.5 rounded-full bg-night"><div className="h-full rounded-full bg-amber" style={{ width: `${(v.amt / top[0][1].amt) * 100}%` }} /></div></li>
                      ))}
                    </ul>
                  )}
                </Card>
                )}
              </div>

              {FEATURES.shift && shifts.length > 0 && (
                <Card title="Shifts">
                  <ul className="divide-y divide-line/70">
                    {shifts.map((s) => {
                      const r = shiftReport(d, s.id);
                      return (
                        <li key={s.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                          <Wallet size={17} className="text-mute" />
                          <div className="min-w-0 flex-1"><div className="font-semibold">{fmtTime(s.openedAt)} to {s.closedAt ? fmtTime(s.closedAt) : "still open"}</div><div className="text-xs text-mute">{s.openedBy}{s.closedBy && s.closedBy !== s.openedBy ? `, closed by ${s.closedBy}` : ""} · started with {peso(s.startingCash)}</div></div>
                          <span className="num font-bold text-amber">{peso(r.sales)}</span>
                          {s.closedAt ? (s.variance === 0 ? <Chip tone="ok">Balanced</Chip> : <Chip tone="danger">{(s.variance ?? 0) > 0 ? "Over " : "Short "}{peso(Math.abs(s.variance ?? 0))}</Chip>) : <Chip tone="amber">Open</Chip>}
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              )}

              <Card title="Bills" hint={`${bills.length} for the day`}>
                {bills.length === 0 ? <p className="text-sm text-mute">No bills were paid this day.</p> : (
                  <ul className="divide-y divide-line/70">
                    {bills.map((b) => (
                      <li key={b.id} className="flex items-center gap-3 py-2.5">
                        <span className="num grid h-9 min-w-9 place-items-center rounded-lg bg-surface2 px-1.5 text-xs font-black">#{b.no}</span>
                        <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{b.tableLabel}</div><div className="text-xs text-mute">{fmtTime(b.at)} · {b.cashier} · {b.payments.map((p) => (p.method === "gcash" ? "GCash" : p.method)).join(" + ")}</div></div>
                        <span className="num font-display text-lg font-black text-amber">{peso(b.total)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
