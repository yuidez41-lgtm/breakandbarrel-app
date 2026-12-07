"use client";
import { useState } from "react";
import { BarChart3, CalendarDays, Gauge, TrendingUp } from "lucide-react";
import Dashboard from "./Dashboard";
import DailyReports from "./DailyReports";
import Reports from "./Reports";
import Insights from "./Insights";
import { cx } from "./ui";

const VIEWS = [
  { id: "today", label: "At a glance", Icon: Gauge },
  { id: "calendar", label: "Calendar", Icon: CalendarDays },
  { id: "reports", label: "Reports", Icon: BarChart3 },
  { id: "profit", label: "Profit", Icon: TrendingUp },
] as const;

/** One place for the money: live summary, day-by-day calendar, and detailed reports. */
export default function Sales() {
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("today");
  return (
    <div>
      <div className="mb-5 grid grid-cols-4 border-b border-line sm:flex sm:gap-2">
        {VIEWS.map((v) => (
          <button key={v.id} onClick={() => setView(v.id)} className={cx("-mb-px flex min-h-12 items-center justify-center gap-2 border-b-2 px-3 text-sm font-semibold transition", view === v.id ? "border-amber text-amber" : "border-transparent text-mute hover:text-ink")}>
            <v.Icon size={17} className="max-sm:hidden" />{v.label}
          </button>
        ))}
      </div>
      {view === "today" && <Dashboard />}
      {view === "calendar" && <DailyReports />}
      {view === "reports" && <Reports />}
      {view === "profit" && <Insights />}
    </div>
  );
}
