"use client";
import { FEATURES } from "@/lib/features";
import { useMemo, useState } from "react";
import { AlertTriangle, Banknote, CreditCard, Smartphone, TrendingDown, TrendingUp, Clock, Wallet, Boxes, Timer } from "lucide-react";
import { useDB, openShift, shiftReport, activeSessionFor, computeCharges } from "@/lib/store";
import { fmtDur, fmtTime, peso, playedMs } from "@/lib/billing";
import { cx, useNow } from "./ui";
import { tableView } from "./Floor";
import TableSheet from "./TableSheet";
import ActivityFeed from "./ActivityFeed";

const DAY = 86400000;
const sod = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();

type Range = "today" | "7d" | "30d";

export default function Dashboard() {
  const d = useDB();
  const now = useNow(1000);
  const [range, setRange] = useState<Range>("today");
  const [hover, setHover] = useState<number | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const today = sod(now);
  const span = range === "today" ? 1 : range === "7d" ? 7 : 30;
  const from = today - (span - 1) * DAY;
  const prevFrom = from - span * DAY;

  const cur = useMemo(() => d.bills.filter((b) => b.at >= from), [d.bills, from]);
  const prev = useMemo(() => d.bills.filter((b) => b.at >= prevFrom && b.at < from), [d.bills, prevFrom, from]);
  const sum = (a: typeof cur, k: "total" | "timeCharge" | "itemsTotal") => a.reduce((x, b) => x + b[k], 0);
  const sales = sum(cur, "total");
  const prevSales = sum(prev, "total");
  const delta = prevSales > 0 ? ((sales - prevSales) / prevSales) * 100 : null;

  // live numbers
  const views = d.tables.map((t) => ({ t, ...tableView(d, t, now) }));
  const inUse = views.filter((v) => v.s && v.s.status === "active").length;
  const liveRunning = d.sessions
    .filter((s) => s.status !== "billed")
    .reduce((a, s) => a + computeCharges(d, { sessionId: s.id }, now).subtotal, 0);
  const tabsValue = d.tabs.filter((t) => t.status === "open").reduce((a, t) => a + computeCharges(d, { tabId: t.id }, now).subtotal, 0);
  const shift = openShift(d);
  const sr = shift ? shiftReport(d, shift.id) : null;

  // sales by hour (today) or by day (range)
  const buckets = useMemo(() => {
    if (range === "today") {
      return Array.from({ length: 24 }, (_, h) => ({
        label: `${h % 12 || 12}${h < 12 ? "a" : "p"}`,
        title: `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`,
        v: d.bills.filter((b) => b.at >= today && new Date(b.at).getHours() === h).reduce((a, b) => a + b.total, 0),
      }));
    }
    return Array.from({ length: span }, (_, i) => {
      const s = from + i * DAY;
      return {
        label: new Date(s).toLocaleDateString("en", span > 7 ? { day: "numeric" } : { weekday: "short" }),
        title: new Date(s).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" }),
        v: d.bills.filter((b) => b.at >= s && b.at < s + DAY).reduce((a, b) => a + b.total, 0),
      };
    });
  }, [d.bills, range, today, span, from]);
  const max = Math.max(1, ...buckets.map((b) => b.v));

  // payment mix
  const pay = { cash: 0, gcash: 0, card: 0 };
  for (const b of cur) for (const p of b.payments) pay[p.method] += p.amount;
  const payTotal = pay.cash + pay.gcash + pay.card;

  // top items
  const top = useMemo(() => {
    const m: Record<string, { qty: number; amt: number }> = {};
    for (const b of cur) for (const l of b.lines) if (!l.label.startsWith("Table time")) {
      const e = (m[l.label] ??= { qty: 0, amt: 0 });
      e.qty += l.qty; e.amt += l.amount;
    }
    return Object.entries(m).sort((a, b) => b[1].amt - a[1].amt).slice(0, 6);
  }, [cur]);
  const topMax = Math.max(1, ...top.map(([, v]) => v.amt));

  // attention list
  const alerts: { tone: "danger" | "warn" | "info"; text: string; table?: string }[] = [];
  for (const v of views) {
    if (v.state === "overtime") alerts.push({ tone: "danger", text: `${v.t.name} is in overtime`, table: v.t.id });
    if (v.state === "checkout") alerts.push({ tone: "warn", text: `${v.t.name} is waiting to be billed`, table: v.t.id });
    if (v.state === "ending") alerts.push({ tone: "warn", text: `${v.t.name} ends in under 10 minutes`, table: v.t.id });
  }
  if (FEATURES.orders) for (const m of d.menu) if (m.active && m.stock !== undefined && m.stock <= 10) alerts.push({ tone: m.stock === 0 ? "danger" : "warn", text: `${m.name}: ${m.stock === 0 ? "out of stock" : m.stock + " left"}` });
  if (FEATURES.shift && !shift) alerts.push({ tone: "info", text: "No shift is open" });

  const avgMins = (() => {
    const done = d.sessions.filter((s) => s.endedAt && s.startedAt >= from);
    return done.length ? done.reduce((a, s) => a + playedMs(s, now), 0) / done.length / 60000 : 0;
  })();

  const kpi = (label: string, value: string, hint: React.ReactNode, Icon: typeof Wallet, accent = false) => (
    <div className={cx("min-w-0 rounded-2xl border bg-surface p-3 sm:p-4", accent ? "border-amber/40 sm:glow" : "border-line")}>
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-mute sm:text-xs">{label}<Icon size={16} className={cx("max-sm:hidden", accent && "text-amber")} /></div>
      <div className={cx("num mt-1 truncate font-display text-xl font-black tracking-tight sm:mt-2 sm:text-3xl", accent && "text-amber")}>{value}</div>
      <div className="mt-1 text-xs text-mute">{hint}</div>
    </div>
  );

  const DeltaPill = delta === null ? <span>No earlier data to compare</span> : (
    <span className={cx("inline-flex items-center gap-1 font-semibold", delta >= 0 ? "text-ok" : "text-danger")}>
      {delta >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}{Math.abs(delta).toFixed(0)}% vs previous {range === "today" ? "day" : span + " days"}
    </span>
  );

  const W = 640, H = 190, pad = 6;
  const bw = (W - pad * 2) / buckets.length;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black tracking-tight">At a glance</h1>
          <p className="text-sm text-mute">{new Date(now).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" })} / live</p>
        </div>
        <div className="flex gap-1 rounded-xl bg-surface p-1">
          {([["today", "Today"], ["7d", "7 days"], ["30d", "30 days"]] as const).map(([id, l]) => (
            <button key={id} onClick={() => setRange(id)} className={cx("min-h-10 rounded-lg px-4 text-sm font-semibold transition", range === id ? "bg-amber text-night" : "text-mute hover:text-ink")}>{l}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpi("Sales", peso(sales), DeltaPill, Wallet, true)}
        {kpi("Running now", peso(liveRunning + tabsValue), `${inUse} ${inUse === 1 ? "table" : "tables"} playing`, Timer)}
        {kpi("Table utilization", `${Math.round((inUse / Math.max(1, d.tables.length)) * 100)}%`, `${inUse} of ${d.tables.length} tables in play`, Clock)}
        {kpi("Avg session", avgMins ? `${Math.round(avgMins)} min` : "n/a", `${cur.length} bills, avg ${peso(cur.length ? sales / cur.length : 0)}`, Boxes)}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-line bg-surface p-4 lg:col-span-2">
          <div className="mb-1 flex items-baseline justify-between">
            <h2 className="font-display font-extrabold">Sales {range === "today" ? "by hour" : "by day"}</h2>
            <span className="num text-sm text-mute">{hover !== null ? `${buckets[hover].title}: ` : "Total: "}<b className="text-amber">{peso(hover !== null ? buckets[hover].v : sales)}</b></span>
          </div>
          <svg viewBox={`0 0 ${W} ${H + 22}`} className="w-full" onMouseLeave={() => setHover(null)} role="img" aria-label="Sales chart">
            {[0.25, 0.5, 0.75, 1].map((g) => (
              <line key={g} x1={pad} x2={W - pad} y1={H - g * (H - 14)} y2={H - g * (H - 14)} stroke="#2a2a30" strokeDasharray="3 4" />
            ))}
            {buckets.map((b, i) => {
              const h = (b.v / max) * (H - 14);
              return (
                <g key={i} onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)}>
                  <rect x={pad + i * bw} y={0} width={bw} height={H + 22} fill="transparent" />
                  <rect x={pad + i * bw + bw * 0.14} y={H - h} width={bw * 0.72} height={Math.max(h, 2)} rx={3} fill={hover === i ? "#ffc65c" : "#f5a524"} opacity={hover === null || hover === i ? 1 : 0.55} />
                  {(buckets.length <= 12 || i % (buckets.length > 24 ? 3 : 2) === 0) && (
                    <text x={pad + i * bw + bw / 2} y={H + 15} textAnchor="middle" fontSize="10" fill="#9a968c">{b.label}</text>
                  )}
                </g>
              );
            })}
          </svg>
          {sales === 0 && <p className="mt-2 text-center text-sm text-mute">No sales in this period yet.</p>}
        </section>

        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="mb-3 font-display font-extrabold">Payment mix</h2>
          <div className="flex flex-wrap items-center gap-4">
            <Donut parts={[["Cash", pay.cash, "#f5a524"], ["GCash", pay.gcash, "#3b9be8"], ["Card", pay.card, "#8e6bd8"]]} total={payTotal} />
            <ul className="min-w-[11rem] flex-1 space-y-2 text-sm">
              {([["Cash", pay.cash, "#f5a524", Banknote], ["GCash", pay.gcash, "#3b9be8", Smartphone], ["Card", pay.card, "#8e6bd8", CreditCard]] as const).map(([n, v, c, I]) => (
                <li key={n} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2"><I size={15} style={{ color: c }} />{n}</span>
                  <span className="num font-semibold">{peso(v)}<span className="ml-1 text-xs text-mute">{payTotal ? Math.round((v / payTotal) * 100) : 0}%</span></span>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-3 text-sm">
            <div><div className="text-xs text-mute">Table time</div><div className="num font-bold">{peso(sum(cur, "timeCharge"))}</div></div>
            {FEATURES.orders && <div><div className="text-xs text-mute">Food and drinks</div><div className="num font-bold">{peso(sum(cur, "itemsTotal"))}</div></div>}
          </div>
        </section>

        {FEATURES.orders && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="mb-3 font-display font-extrabold">Top sellers</h2>
          {top.length === 0 && <p className="text-sm text-mute">Nothing sold yet.</p>}
          <ul className="space-y-3">
            {top.map(([n, v]) => (
              <li key={n}>
                <div className="flex justify-between text-sm"><span className="truncate pr-2">{n}</span><span className="num shrink-0 text-mute">{v.qty} / <b className="text-ink">{peso(v.amt)}</b></span></div>
                <div className="mt-1 h-1.5 rounded-full bg-night"><div className="h-full rounded-full bg-amber" style={{ width: `${(v.amt / topMax) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
        )}

        <section className={cx("rounded-2xl border border-line bg-surface p-4", !FEATURES.orders && !FEATURES.shift && "lg:col-span-3")}>
          <h2 className="mb-3 flex items-center gap-2 font-display font-extrabold">Needs attention {alerts.length > 0 && <span className="rounded-full bg-ember/20 px-2 py-0.5 text-xs text-ember">{alerts.length}</span>}</h2>
          {alerts.length === 0 && <p className="text-sm text-mute">All clear. No issues right now.</p>}
          <ul className="space-y-2">
            {alerts.slice(0, 7).map((a, i) => (
              <li key={i}>
                <button
                  disabled={!a.table}
                  onClick={() => a.table && setOpenId(a.table)}
                  className={cx("flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm", a.tone === "danger" ? "bg-danger/10 text-danger" : a.tone === "warn" ? "bg-ember/10 text-ember" : "bg-surface2 text-mute", a.table && "hover:brightness-125")}
                >
                  <AlertTriangle size={15} className="shrink-0" />{a.text}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {FEATURES.shift && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="mb-3 font-display font-extrabold">Current shift</h2>
          {sr ? (
            <div className="space-y-1.5 text-sm">
              <Row k="Opened" v={`${fmtTime(sr.shift.openedAt)} by ${sr.shift.openedBy}`} />
              <Row k="Bills" v={String(sr.bills.length)} />
              <Row k="Sales" v={peso(sr.sales)} bold />
              <Row k="Expected cash" v={peso(sr.expectedCash)} />
              <Row k="Running time" v={fmtDur(now - sr.shift.openedAt)} />
            </div>
          ) : <p className="text-sm text-mute">No shift open. Open one from the Shift tab.</p>}
        </section>
        )}

        <section className="rounded-2xl border border-line bg-surface p-4 lg:col-span-3">
          <h2 className="mb-3 font-display font-extrabold">Recent activity</h2>
          <ActivityFeed limit={10} />
        </section>
      </div>
      {openId && <TableSheet tableId={openId} onClose={() => setOpenId(null)} />}
      <span className="hidden">{activeSessionFor(d, "")?.id}</span>
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return <div className={cx("flex justify-between", bold && "border-t border-line pt-1.5 font-bold")}><span className="text-mute">{k}</span><span className="num">{v}</span></div>;
}

export function Donut({ parts, total }: { parts: [string, number, string][]; total: number }) {
  const r = 38, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0 -rotate-90" role="img" aria-label="Payment mix">
      <circle cx="50" cy="50" r={r} fill="none" stroke="#232326" strokeWidth="14" />
      {total > 0 && parts.map(([n, v, col]) => {
        const len = (v / total) * c;
        const el = <circle key={n} cx="50" cy="50" r={r} fill="none" stroke={col} strokeWidth="14" strokeDasharray={`${Math.max(0, len - 1)} ${c}`} strokeDashoffset={-off} />;
        off += len;
        return el;
      })}
    </svg>
  );
}
