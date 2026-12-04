"use client";
import { FEATURES } from "@/lib/features";
import { useMemo, useState } from "react";
import { Banknote, ChevronDown, CreditCard, Download, Percent, Printer, Receipt, Search, Smartphone, Table2, TrendingDown, TrendingUp, UtensilsCrossed, Ban } from "lucide-react";
import { useDB, actions, isManager, sumPayments } from "@/lib/store";
import { fmtTime, peso } from "@/lib/billing";
import { useUser } from "@/lib/useUser";
import { printBillViaAgent } from "@/lib/agent";
import type { Bill, PayMethod } from "@/lib/types";
import { Btn, Card, Chip, cx, downloadCsv, Empty, inputCls, ManagerGate, Modal, PageHeader, Segmented, Stat } from "./ui";
import { ReceiptPreview } from "./Receipt";
import { Donut } from "./Dashboard";

const DAY = 86400000;
const sod = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();
type Range = "today" | "7d" | "30d" | "all";
const RANGES: { id: Range; label: string }[] = [{ id: "today", label: "Today" }, { id: "7d", label: "7 days" }, { id: "30d", label: "30 days" }, { id: "all", label: "All time" }];
const METHOD_ICON = { cash: Banknote, gcash: Smartphone, card: CreditCard };
const COLORS = { cash: "#f5a524", gcash: "#3b9be8", card: "#8e6bd8" };

export default function Reports() {
  const d = useDB();
  const user = useUser();
  const [range, setRange] = useState<Range>("today");
  const [method, setMethod] = useState<"all" | PayMethod>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [reprint, setReprint] = useState<Bill | null>(null);
  const [voidB, setVoidB] = useState<Bill | null>(null);
  const [gate, setGate] = useState<Bill | null>(null);
  const [reason, setReason] = useState("");
  const [hover, setHover] = useState<number | null>(null);

  const today = sod(Date.now());
  const span = range === "today" ? 1 : range === "7d" ? 7 : range === "30d" ? 30 : 0;
  const from = range === "all" ? 0 : today - (span - 1) * DAY;
  const prevFrom = from - span * DAY;

  const bills = useMemo(() => d.bills.filter((b) => b.at >= from), [d.bills, from]);
  const prev = useMemo(() => (span ? d.bills.filter((b) => b.at >= prevFrom && b.at < from) : []), [d.bills, span, prevFrom, from]);
  const sales = bills.reduce((a, b) => a + b.total, 0);
  const prevSales = prev.reduce((a, b) => a + b.total, 0);
  const delta = prevSales > 0 ? ((sales - prevSales) / prevSales) * 100 : null;
  const timeSales = bills.reduce((a, b) => a + b.timeCharge, 0);
  const itemSales = bills.reduce((a, b) => a + b.itemsTotal, 0);
  const discounts = bills.reduce((a, b) => a + b.discount, 0);
  const pay = sumPayments(bills);
  const payTotal = pay.cash + pay.gcash + pay.card;
  const voids = d.audit.filter((a) => a.at >= from && (a.action === "void-bill" || a.action === "void-item" || a.action === "void-session")).length;

  const trend = useMemo(() => {
    const n = range === "all" ? 30 : Math.max(span, 1);
    if (range === "today") {
      return Array.from({ length: 24 }, (_, h) => ({
        label: `${h % 12 || 12}${h < 12 ? "a" : "p"}`, title: `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`,
        v: bills.filter((b) => new Date(b.at).getHours() === h).reduce((a, b) => a + b.total, 0),
      }));
    }
    const start = today - (n - 1) * DAY;
    return Array.from({ length: n }, (_, i) => {
      const s = start + i * DAY;
      return {
        label: new Date(s).toLocaleDateString("en", n > 7 ? { day: "numeric" } : { weekday: "short" }),
        title: new Date(s).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" }),
        v: d.bills.filter((b) => b.at >= s && b.at < s + DAY).reduce((a, b) => a + b.total, 0),
      };
    });
  }, [range, span, bills, d.bills, today]);
  const tmax = Math.max(1, ...trend.map((x) => x.v));

  const hours = useMemo(() => {
    const h = Array.from({ length: 24 }, () => 0);
    for (const s of d.sessions) {
      if (s.startedAt < from) continue;
      const end = s.endedAt ?? Date.now();
      for (let t = s.startedAt; t < end; t += 10 * 60000) h[new Date(t).getHours()] += 10;
    }
    return h;
  }, [d.sessions, from]);
  const hmax = Math.max(1, ...hours);

  const perTable = useMemo(() => {
    const m: Record<string, number> = {};
    for (const b of bills) {
      const k = b.tableLabel.split(" · ")[0];
      m[k] = (m[k] ?? 0) + b.total;
    }
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [bills]);
  const top = useMemo(() => {
    const m: Record<string, { qty: number; amt: number }> = {};
    for (const b of bills) for (const l of b.lines) if (!l.label.startsWith("Table time")) {
      const e = (m[l.label] ??= { qty: 0, amt: 0 });
      e.qty += l.qty; e.amt += l.amount;
    }
    return Object.entries(m).sort((a, b) => b[1].amt - a[1].amt).slice(0, 7);
  }, [bills]);

  const listed = bills.filter((b) => (method === "all" || b.payments.some((p) => p.method === method)) && (!q || `${b.no} ${b.tableLabel} ${b.cashier}`.toLowerCase().includes(q.toLowerCase())));

  const exportCsv = () =>
    downloadCsv(`break-and-barrel-bills-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Bill no", "Date", "Time", "Table or guest", "Table time", "Food and drinks", "Discount", "Total", "Payment", "Cashier"],
      ...listed.map((b) => [b.no, new Date(b.at).toLocaleDateString("en-PH"), fmtTime(b.at), b.tableLabel, b.timeCharge, b.itemsTotal, b.discount, b.total, b.payments.map((p) => `${p.method} ${p.amount}`).join(" + "), b.cashier]),
    ]);

  const W = 640, H = 170, pad = 6, bw = (W - pad * 2) / trend.length;

  return (
    <div>
      <PageHeader title="Reports" sub="Sales, payments and how busy the tables are.">
        <Segmented value={range} onChange={setRange} options={RANGES} />
        <Btn size="sm" onClick={exportCsv} disabled={listed.length === 0}><Download size={15} className="mr-1.5 inline -mt-0.5" />Export CSV</Btn>
      </PageHeader>

      <div className={cx("grid grid-cols-2 gap-3", FEATURES.orders ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
        <Stat label="Net sales" value={peso(sales)} accent Icon={Receipt} hint={delta === null ? "No earlier period to compare" : (
          <span className={cx("inline-flex items-center gap-1 font-semibold", delta >= 0 ? "text-ok" : "text-danger")}>{delta >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}{Math.abs(delta).toFixed(0)}% vs previous period</span>
        )} />
        <Stat label="Bills" value={String(bills.length)} Icon={Receipt} hint={`Average ${peso(bills.length ? sales / bills.length : 0)}`} />
        <Stat label="Table time" value={peso(timeSales)} Icon={Table2} hint={`${sales ? Math.round((timeSales / sales) * 100) : 0}% of sales`} />
        {FEATURES.orders && <Stat label="Food and drinks" value={peso(itemSales)} Icon={UtensilsCrossed} hint={`${sales ? Math.round((itemSales / sales) * 100) : 0}% of sales`} />}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={range === "today" ? "Sales by hour" : "Sales by day"} action={<span className="num text-sm text-mute">{hover !== null ? <>{trend[hover].title}: <b className="text-amber">{peso(trend[hover].v)}</b></> : <>Total <b className="text-amber">{peso(trend.reduce((a, x) => a + x.v, 0))}</b></>}</span>}>
          <svg viewBox={`0 0 ${W} ${H + 22}`} className="w-full" onMouseLeave={() => setHover(null)} role="img" aria-label="Sales chart">
            {[0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1={pad} x2={W - pad} y1={H - g * (H - 12)} y2={H - g * (H - 12)} stroke="#2a2a30" strokeDasharray="3 4" />)}
            {trend.map((b, i) => {
              const h = (b.v / tmax) * (H - 12);
              return (
                <g key={i} onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)}>
                  <rect x={pad + i * bw} y={0} width={bw} height={H + 22} fill="transparent" />
                  <rect x={pad + i * bw + bw * 0.15} y={H - h} width={bw * 0.7} height={Math.max(h, 2)} rx={3} fill={hover === i ? "#ffc65c" : "#f5a524"} opacity={hover === null || hover === i ? 1 : 0.5} />
                  {(trend.length <= 12 || i % (trend.length > 24 ? 3 : 2) === 0) && <text x={pad + i * bw + bw / 2} y={H + 15} textAnchor="middle" fontSize="10" fill="#9a968c">{b.label}</text>}
                </g>
              );
            })}
          </svg>
        </Card>

        <Card title="Payment mix">
          <div className="flex flex-wrap items-center gap-4">
            <Donut parts={[["Cash", pay.cash, COLORS.cash], ["GCash", pay.gcash, COLORS.gcash], ["Card", pay.card, COLORS.card]]} total={payTotal} />
            <ul className="min-w-[11rem] flex-1 space-y-2.5 text-sm">
              {(["cash", "gcash", "card"] as const).map((m) => {
                const I = METHOD_ICON[m];
                return (
                  <li key={m} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 capitalize"><I size={15} style={{ color: COLORS[m] }} />{m === "gcash" ? "GCash" : m}</span>
                    <span className="num font-semibold">{peso(pay[m])}<span className="ml-1 text-xs text-mute">{payTotal ? Math.round((pay[m] / payTotal) * 100) : 0}%</span></span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm">
            <div><div className="flex items-center gap-1 text-xs text-mute"><Percent size={12} />Discounts given</div><div className="num font-bold">{peso(discounts)}</div></div>
            <div><div className="flex items-center gap-1 text-xs text-mute"><Ban size={12} />Voids</div><div className={cx("num font-bold", voids > 0 && "text-ember")}>{voids}</div></div>
          </div>
        </Card>

        <Card className="lg:col-span-2" title="Busiest hours" hint="Table play time by hour of day. Darker means busier.">
          <div className="grid grid-cols-12 gap-1.5">
            {hours.map((m, h) => (
              <div key={h} className="text-center" title={`${m} play-minutes`}>
                <div className="aspect-[4/3] rounded-lg" style={{ background: m ? `rgba(245,165,36,${0.15 + (m / hmax) * 0.85})` : "#1f1f22" }} />
                <span className="mt-1 block text-[10px] text-mute">{h % 12 || 12}{h < 12 ? "a" : "p"}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Revenue per table">
          {perTable.length === 0 ? <p className="text-sm text-mute">No sales in this period.</p> : (
            <ul className="space-y-3">
              {perTable.slice(0, 8).map(([k, v]) => (
                <li key={k}><div className="flex justify-between text-sm"><span>{k}</span><span className="num font-semibold">{peso(v)}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-night"><div className="h-full rounded-full bg-amber" style={{ width: `${(v / perTable[0][1]) * 100}%` }} /></div></li>
              ))}
            </ul>
          )}
        </Card>

        {FEATURES.orders && (
        <Card className="lg:col-span-3" title="Top sellers">
          {top.length === 0 ? <p className="text-sm text-mute">Nothing sold in this period.</p> : (
            <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
              {top.map(([k, v], i) => (
                <li key={k} className="flex items-center gap-3">
                  <span className="num grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface2 text-xs font-bold text-mute">{i + 1}</span>
                  <div className="min-w-0 flex-1"><div className="flex justify-between text-sm"><span className="truncate pr-2">{k}</span><span className="num shrink-0 text-mute">{v.qty} sold · <b className="text-ink">{peso(v.amt)}</b></span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-night"><div className="h-full rounded-full bg-amber" style={{ width: `${(v.amt / top[0][1].amt) * 100}%` }} /></div></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        )}
      </div>

      <Card className="mt-4" title="Bills" hint={`${listed.length} in this period`} action={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className={cx(inputCls, "min-h-10 w-44 py-1 pl-9")} placeholder="Search bills" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Segmented value={method} onChange={setMethod} options={[{ id: "all", label: "All" }, { id: "cash", label: "Cash" }, { id: "gcash", label: "GCash" }, { id: "card", label: "Card" }]} />
        </div>
      }>
        {listed.length === 0 ? <Empty Icon={Receipt} title="No bills yet" hint="Paid bills show up here with the items, payment method and who took the payment." /> : (
          <ul className="divide-y divide-line/70">
            {listed.slice(0, 80).map((b) => {
              const isOpen = open === b.id;
              return (
                <li key={b.id}>
                  <button onClick={() => setOpen(isOpen ? null : b.id)} className="flex w-full items-center gap-3 py-3 text-left transition hover:bg-surface2/40">
                    <span className="num grid h-10 min-w-10 place-items-center rounded-xl bg-surface2 px-2 text-sm font-black">#{b.no}</span>
                    <div className="min-w-0 flex-1"><div className="truncate font-semibold">{b.tableLabel}</div><div className="text-xs text-mute">{new Date(b.at).toLocaleDateString("en-PH", { month: "short", day: "numeric" })} · {fmtTime(b.at)} · {b.cashier}</div></div>
                    <div className="hidden gap-1 sm:flex">{Array.from(new Set(b.payments.map((p) => p.method))).map((m) => <Chip key={m} tone={m === "cash" ? "amber" : m === "gcash" ? "slate" : "violet"}>{m === "gcash" ? "GCash" : m[0].toUpperCase() + m.slice(1)}</Chip>)}</div>
                    <span className="num w-28 text-right font-display text-lg font-black text-amber">{peso(b.total)}</span>
                    <ChevronDown size={18} className={cx("text-mute transition", isOpen && "rotate-180")} />
                  </button>
                  {isOpen && (
                    <div className="mb-3 rounded-2xl bg-night p-4">
                      {b.lines.map((l, i) => <div key={i} className="flex justify-between py-0.5 text-sm"><span>{l.qty > 1 ? `${l.qty} x ` : ""}{l.label}</span><span className="num">{peso(l.amount)}</span></div>)}
                      {b.discount > 0 && <div className="flex justify-between py-0.5 text-sm text-ok"><span>{b.discountLabel}</span><span className="num">-{peso(b.discount)}</span></div>}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                        <span className="text-xs text-mute">{b.payments.map((p) => `${p.method === "gcash" ? "GCash" : p.method} ${peso(p.amount)}${p.ref ? " (ref " + p.ref + ")" : ""}`).join(" + ")}{b.tendered ? ` · received ${peso(b.tendered)}` : ""}{b.change > 0 ? ` · change ${peso(b.change)}` : ""}</span>
                        <div className="flex gap-2">
                          <Btn size="sm" onClick={() => setReprint(b)}><Printer size={15} className="mr-1.5 inline -mt-0.5" />Reprint</Btn>
                          <Btn size="sm" v="ghost" className="text-danger" onClick={() => (isManager(user) ? setVoidB(b) : setGate(b))}>Void bill</Btn>
                        </div>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {reprint && (
        <Modal title={`Reprint bill #${reprint.no}`} onClose={() => setReprint(null)}>
          <Btn v="primary" className="w-full" onClick={async () => { if (!(await printBillViaAgent(reprint, d.settings, false))) window.print(); }}><Printer size={18} className="mr-2 inline -mt-0.5" />Print</Btn>
          <ReceiptPreview bill={reprint} settings={d.settings} className="mt-4" />
        </Modal>
      )}
      {gate && <ManagerGate user={user} title="Void bill" onClose={() => setGate(null)} onOk={() => { setVoidB(gate); setGate(null); }} />}
      {voidB && (
        <Modal title={`Void bill #${voidB.no}`} onClose={() => setVoidB(null)}>
          <p className="mb-3 text-sm text-mute">This removes the bill from sales. It is logged with your reason.</p>
          <input className={inputCls} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Btn v="danger" className="mt-3 w-full" disabled={!reason.trim()} onClick={() => { actions.voidBill(user?.name ?? "?", voidB.id, reason); setVoidB(null); setReason(""); }}>Void bill</Btn>
        </Modal>
      )}
    </div>
  );
}
