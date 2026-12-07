"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import { useDB, sumPayments } from "@/lib/store";
import { peso } from "@/lib/billing";
import { inUse } from "@/lib/payments";
import { itemProfit, kitchenDelays, LATE_MINS, staffActivity, tableUse } from "@/lib/insights";
import { Btn, Card, cx, downloadCsv, PageHeader, Segmented, Stat } from "./ui";

const DAY = 86400000;
const RANGES = [{ id: "1", label: "Today" }, { id: "7", label: "7 days" }, { id: "30", label: "30 days" }, { id: "0", label: "All time" }] as const;
const hrs = (mins: number) => `${Math.floor(mins / 60)}h ${Math.round(mins % 60)}m`;

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  if (!rows.length) return <p className="text-sm text-mute">Nothing in this period yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[30rem] text-sm">
        <thead><tr className="text-left text-xs uppercase text-mute">{head.map((h, i) => <th key={h} className={cx("py-2 font-bold", i > 0 && "text-right")}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line/70">
          {rows.map((r, n) => <tr key={n}>{r.map((c, i) => <td key={i} className={cx("py-2.5", i ? "num text-right" : "font-semibold")}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

/** Profit per item, idle tables, kitchen delays and what each staff member did. */
export default function Insights() {
  const d = useDB();
  const [days, setDays] = useState<(typeof RANGES)[number]["id"]>("7");
  const from = days === "0" ? 0 : new Date(new Date().setHours(0, 0, 0, 0)).getTime() - (Number(days) - 1) * DAY;
  const profit = itemProfit(d, from);
  const tables = tableUse(d, from, Date.now());
  const kitchen = kitchenDelays(d, from, Date.now());
  const staff = staffActivity(d, from);
  const pay = sumPayments(d.bills.filter((b) => b.at >= from));
  const costed = profit.filter((p) => p.cost !== undefined);
  const uncosted = profit.length - costed.length;

  const exportProfit = () =>
    downloadCsv(`item-profit-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Item", "Sold", "Sales", "Cost", "Profit", "Margin %"],
      ...profit.map((p) => [p.name, p.qty, p.sales, p.cost ?? "", p.profit ?? "", p.margin ?? ""]),
    ]);

  return (
    <div>
      <PageHeader title="Profit and operations" sub="What earns, what sits idle, what is slow, and who did what.">
        <Segmented value={days} onChange={setDays} options={[...RANGES]} />
        <Btn size="sm" onClick={exportProfit} disabled={!profit.length}><Download size={15} className="mr-1.5 inline -mt-0.5" />Export CSV</Btn>
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Food and drink profit" value={peso(costed.reduce((a, p) => a + p.profit!, 0))} accent hint={uncosted ? `${uncosted} items have no cost set` : "Before discounts"} />
        <Stat label="Tables in use" value={`${tables.usedPct}%`} hint={`${hrs(tables.idleMins)} idle in total`} />
        <Stat label="Average prep time" value={`${kitchen.average} min`} hint={`${kitchen.late} of ${kitchen.count} over ${LATE_MINS} min`} />
        <Stat label="Cash collected" value={peso(pay.cash)} hint={inUse(d.settings, pay).filter((m) => m.id !== "cash").map((m) => `${m.label} ${peso(pay[m.id])}`).join(" · ")} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Most profitable items" hint="Set a cost or recipe on each menu item to see profit.">
          <Table head={["Item", "Sold", "Sales", "Cost", "Profit", "Margin"]} rows={profit.slice(0, 20).map((p) => [p.name, p.qty, peso(p.sales), p.cost === undefined ? "not set" : peso(p.cost), p.profit === undefined ? "" : <b className={p.profit < 0 ? "text-danger" : "text-ok"}>{peso(p.profit)}</b>, p.margin === undefined ? "" : `${p.margin}%`])} />
        </Card>
        <Card title="Table use and idle time" hint="Compared with the hours the hall was active each day (first game to last game).">
          <Table head={["Table", "Games", "Played", "Idle", "In use", "Sales"]} rows={tables.rows.map((t) => [t.name, t.games, hrs(t.usedMins), hrs(t.idleMins), <b key="p" className={t.usedPct < 25 ? "text-ember" : ""}>{t.usedPct}%</b>, peso(t.sales)])} />
        </Card>
        <Card title="Slowest orders" hint="From sent to the bar or kitchen until marked ready.">
          <Table head={["Item", "Station", "Sent", "Minutes"]} rows={kitchen.slowest.map((k) => [`${k.qty} x ${k.name}`, k.station === "bar" ? "Bar" : "Kitchen", new Date(k.at).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), <b key="m" className={k.mins > LATE_MINS ? "text-danger" : ""}>{k.mins}{k.waiting ? " (waiting)" : ""}</b>])} />
        </Card>
        <Card title="By staff member" hint="Payments, discounts, voids and other adjustments. The full list is in Settings, Activity log.">
          <Table head={["Name", "Bills", "Collected", "Discounts", "Voids", "Changes"]} rows={staff.map((s) => [s.name, s.bills, peso(s.collected), peso(s.discounts), <b key="v" className={s.voids ? "text-danger" : ""}>{s.voids}</b>, s.changes])} />
        </Card>
      </div>
    </div>
  );
}
