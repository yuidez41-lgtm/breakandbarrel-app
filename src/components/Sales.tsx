"use client";
import { useState } from "react";
import { BarChart3, CalendarDays, Gauge } from "lucide-react";
import Dashboard from "./Dashboard";
import DailyReports from "./DailyReports";
import Reports from "./Reports";
import { cx } from "./ui";

const VIEWS = [
  { id: "today", label: "At a glance", Icon: Gauge },
  { id: "calendar", label: "Calendar", Icon: CalendarDays },
  { id: "reports", label: "Reports and bills", Icon: BarChart3 },
] as const;

/** One place for the money: live summary, day-by-day calendar, and detailed reports. */
export default function Sales() {
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("today");
  return (
    <div>
      <div className="mb-5 flex gap-2 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none]">
        {VIEWS.map((v) => (
          <button key={v.id} onClick={() => setView(v.id)} className={cx("-mb-px flex min-h-12 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition", view === v.id ? "border-amber text-amber" : "border-transparent text-mute hover:text-ink")}>
            <v.Icon size={17} />{v.label}
          </button>
        ))}
      </div>
      {view === "today" && <Dashboard />}
      {view === "calendar" && <DailyReports />}
      {view === "reports" && <Reports />}
    </div>
  );
}
