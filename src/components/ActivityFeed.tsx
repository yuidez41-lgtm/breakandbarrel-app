"use client";
import { useState } from "react";
import { Ban, CirclePlay, Receipt, Search, Wallet } from "lucide-react";
import { dayKey, useDB } from "@/lib/store";
import { describe, ago, dayLabel, type ActivityGroup } from "@/lib/activity";
import { fmtTime, peso } from "@/lib/billing";
import { cx, inputCls, useNow } from "./ui";

const TONE = {
  amber: ["bg-amber/15 text-amber", "border-l-amber"],
  ok: ["bg-ok/15 text-ok", "border-l-ok"],
  danger: ["bg-danger/15 text-danger", "border-l-danger"],
  mute: ["bg-surface2 text-mute", "border-l-line"],
  slate: ["bg-slate/15 text-slate", "border-l-slate"],
};
const FILTERS: { id: "all" | ActivityGroup; label: string }[] = [
  { id: "all", label: "All" },
  { id: "tables", label: "Tables" },
  { id: "sales", label: "Sales" },
  { id: "staff", label: "Staff and cash" },
];

/** `detailed` is the full activity log: today's summary, search, who did it, and a total for every day. */
export default function ActivityFeed({ limit = 12, showFilters = true, detailed = false }: { limit?: number; showFilters?: boolean; detailed?: boolean }) {
  const d = useDB();
  const now = useNow(30000);
  const [f, setF] = useState<"all" | ActivityGroup>("all");
  const [who, setWho] = useState("all");
  const [q, setQ] = useState("");
  const all = d.audit.map((a) => describe(a, d));
  const people = Array.from(new Set(all.map((a) => a.actor)));
  const rows = all
    .filter((a) => a.title !== "Signed in" || f === "staff")
    .filter((a) => (f === "all" || a.group === f) && (who === "all" || a.actor === who))
    .filter((a) => !q || `${a.title} ${a.sub ?? ""} ${a.actor}`.toLowerCase().includes(q.toLowerCase()))
    .slice(0, limit);

  const today = dayKey(now);
  const todayAudit = d.audit.filter((a) => dayKey(a.at) === today);
  const todayBills = d.bills.filter((b) => dayKey(b.at) === today);
  const takings = (k: string) => d.bills.filter((b) => dayKey(b.at) === k).reduce((a, b) => a + b.total, 0);
  const stats = [
    { label: "Games started today", value: String(todayAudit.filter((a) => a.action === "start").length), Icon: CirclePlay, tone: "text-amber" },
    { label: "Bills paid today", value: String(todayBills.length), Icon: Receipt, tone: "text-ok" },
    { label: "Money in today", value: peso(takings(today)), Icon: Wallet, tone: "text-amber" },
    { label: "Voids today", value: String(todayAudit.filter((a) => a.action.startsWith("void")).length), Icon: Ban, tone: "text-danger" },
  ];

  let last = "";
  return (
    <div>
      {detailed && (
        <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-3xl border border-line bg-surface p-4">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-mute">{s.label}<s.Icon size={18} className={s.tone} /></div>
              <div className="num mt-2 font-display text-2xl font-black">{s.value}</div>
            </div>
          ))}
        </div>
      )}
      {showFilters && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {FILTERS.map((x) => (
            <button key={x.id} onClick={() => setF(x.id)} className={cx("min-h-10 rounded-full px-3.5 text-sm font-semibold transition", f === x.id ? "bg-amber text-night" : "bg-surface2 text-mute hover:text-ink")}>{x.label}</button>
          ))}
          {detailed && (
            <div className="relative ml-auto">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
              <input aria-label="Search the log" className={cx(inputCls, "min-h-10 w-56 py-1 pl-9 text-sm")} placeholder="Search the log" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          )}
        </div>
      )}
      {detailed && people.length > 1 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-bold uppercase tracking-[.14em] text-mute">Who</span>
          {["all", ...people].map((p) => <button key={p} onClick={() => setWho(p)} className={cx("min-h-9 rounded-full border px-3 text-xs font-semibold transition", who === p ? "border-amber bg-amber/10 text-amber" : "border-line text-mute hover:text-ink")}>{p === "all" ? "Everyone" : p}</button>)}
        </div>
      )}
      {rows.length === 0 && <p className="py-6 text-center text-sm text-mute">Nothing to show. Activity appears here as staff start tables, take orders and close bills.</p>}
      <ol>
        {rows.map((a) => {
          const day = dayLabel(a.at, now);
          const head = day !== last ? day : null;
          last = day;
          const [chip, edge] = TONE[a.tone];
          return (
            <li key={a.id}>
              {head && (
                <div className="mb-2 mt-5 flex items-baseline justify-between gap-3 border-b border-line pb-1.5 first:mt-0">
                  <span className="font-display text-sm font-black">{head}</span>
                  {detailed && <span className="num text-xs text-mute">Money in <b className="text-amber">{peso(takings(dayKey(a.at)))}</b></span>}
                </div>
              )}
              {detailed ? (
                <div className={cx("mb-2 grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-2xl border border-line border-l-4 bg-surface p-3.5", edge)}>
                  <span className={cx("grid h-11 w-11 place-items-center rounded-xl", chip)}><a.Icon size={20} /></span>
                  <div className="min-w-0">
                    <div className="font-semibold">{a.title}</div>
                    {a.sub && <div className="text-sm text-mute">{a.sub}</div>}
                  </div>
                  <div className="text-right">
                    <div className="num text-sm font-bold">{fmtTime(a.at)}</div>
                    <div className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-night py-0.5 pl-1 pr-2.5 text-xs font-semibold">
                      <span className="grid h-5 w-5 place-items-center rounded-full bg-amber text-[10px] font-black text-night">{a.actor.slice(0, 1).toUpperCase()}</span>{a.actor}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3 rounded-xl px-1 py-2 transition hover:bg-surface2/60">
                  <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full", chip)}><a.Icon size={17} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-semibold">{a.title}</span>
                      <span className="num shrink-0 text-xs text-mute">{ago(a.at, now)}</span>
                    </div>
                    <div className="truncate text-xs text-mute">{a.sub ? `${a.sub} · ` : ""}by {a.actor}</div>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
