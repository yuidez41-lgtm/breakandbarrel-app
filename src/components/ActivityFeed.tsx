"use client";
import { useState } from "react";
import { useDB } from "@/lib/store";
import { describe, ago, dayLabel, type ActivityGroup } from "@/lib/activity";
import { cx, useNow } from "./ui";

const TONE = {
  amber: "bg-amber/15 text-amber",
  ok: "bg-ok/15 text-ok",
  danger: "bg-danger/15 text-danger",
  mute: "bg-surface2 text-mute",
  slate: "bg-slate/15 text-slate",
};
const FILTERS: { id: "all" | ActivityGroup; label: string }[] = [
  { id: "all", label: "All" },
  { id: "tables", label: "Tables" },
  { id: "sales", label: "Sales" },
  { id: "staff", label: "Staff and cash" },
];

export default function ActivityFeed({ limit = 12, showFilters = true }: { limit?: number; showFilters?: boolean }) {
  const d = useDB();
  const now = useNow(30000);
  const [f, setF] = useState<"all" | ActivityGroup>("all");
  const rows = d.audit.map((a) => describe(a, d)).filter((a) => a.title !== "Signed in" || f === "staff").filter((a) => f === "all" || a.group === f).slice(0, limit);

  let last = "";
  return (
    <div>
      {showFilters && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {FILTERS.map((x) => (
            <button key={x.id} onClick={() => setF(x.id)} className={cx("min-h-9 rounded-full px-3.5 text-xs font-semibold transition", f === x.id ? "bg-amber text-night" : "bg-surface2 text-mute hover:text-ink")}>{x.label}</button>
          ))}
        </div>
      )}
      {rows.length === 0 && <p className="py-6 text-center text-sm text-mute">Nothing to show yet. Activity appears here as staff start tables, take orders and close bills.</p>}
      <ol className="relative">
        {rows.map((a) => {
          const day = dayLabel(a.at, now);
          const head = day !== last ? day : null;
          last = day;
          return (
            <li key={a.id}>
              {head && <div className="mb-2 mt-3 text-[11px] font-bold uppercase tracking-[.14em] text-mute first:mt-0">{head}</div>}
              <div className="flex items-start gap-3 rounded-xl px-1 py-2 transition hover:bg-surface2/60">
                <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full", TONE[a.tone])}><a.Icon size={17} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-semibold">{a.title}</span>
                    <span className="num shrink-0 text-xs text-mute">{ago(a.at, now)}</span>
                  </div>
                  <div className="truncate text-xs text-mute">{a.sub ? `${a.sub} · ` : ""}by {a.actor}</div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
