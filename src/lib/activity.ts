import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight, Ban, Banknote, CirclePlay, CircleStop, CirclePause, Clock, DoorClosed, DoorOpen, LogIn, PlusCircle, Receipt,
  RotateCcw, Trash2, Wallet, Users, CalendarClock, Undo2,
} from "lucide-react";
import type { AuditLog, DB } from "./types";
import { fmtMins, peso } from "./billing";

export type ActivityGroup = "tables" | "sales" | "staff";
export interface Activity {
  id: string;
  at: number;
  actor: string;
  Icon: LucideIcon;
  title: string;
  sub?: string;
  tone: "amber" | "ok" | "danger" | "mute" | "slate";
  group: ActivityGroup;
}

/** Turns a raw audit row into something a person can read. */
export function describe(a: AuditLog, d: DB): Activity {
  const tbl = (t: string) => d.tables.find((x) => x.id === t)?.name ?? t;
  const base = { id: a.id, at: a.at, actor: a.actor };
  const det = a.detail ?? "";
  switch (a.action) {
    case "login":
      return { ...base, Icon: LogIn, title: "Signed in", tone: "mute", group: "staff" };
    case "start": {
      const m = det.match(/^(open|prepaid)(?: (\d+)m)? @ (.+)$/);
      const how = m ? (m[1] === "open" ? "Open time" : `Prepaid ${fmtMins(+m[2])}`) : det;
      return { ...base, Icon: CirclePlay, title: `Started ${tbl(a.target)}`, sub: m ? `${how}, ${m[3]} rate` : how, tone: "amber", group: "tables" };
    }
    case "pause":
      return { ...base, Icon: CirclePause, title: `Paused ${tbl(a.target)}`, sub: det || undefined, tone: "slate", group: "tables" };
    case "resume":
      return { ...base, Icon: CirclePlay, title: `Resumed ${tbl(a.target)}`, tone: "amber", group: "tables" };
    case "extend":
      return { ...base, Icon: PlusCircle, title: `Extended ${tbl(a.target)}`, sub: `Added ${fmtMins(parseInt(det.replace(/\D/g, "")) || 0)}`, tone: "amber", group: "tables" };
    case "transfer":
      return { ...base, Icon: ArrowLeftRight, title: `Moved ${tbl(a.target)} to ${tbl(det.replace("-> ", ""))}`, tone: "slate", group: "tables" };
    case "end":
      return { ...base, Icon: CircleStop, title: `Ended ${tbl(a.target)}`, sub: "Ready to bill", tone: "amber", group: "tables" };
    case "reopen":
      return { ...base, Icon: RotateCcw, title: `Reopened ${tbl(a.target)}`, tone: "slate", group: "tables" };
    case "void-session":
      return { ...base, Icon: Trash2, title: `Voided session on ${tbl(a.target)}`, sub: det, tone: "danger", group: "tables" };
    case "close-table":
      return { ...base, Icon: DoorClosed, title: `Closed ${a.target}`, sub: det || undefined, tone: "mute", group: "tables" };
    case "open-table":
      return { ...base, Icon: DoorOpen, title: `Reopened ${a.target}`, tone: "mute", group: "tables" };
    case "open-tab":
      return { ...base, Icon: Users, title: `Opened walk-in order`, sub: a.target || undefined, tone: "mute", group: "sales" };
    case "void-item":
      return { ...base, Icon: Ban, title: `Voided ${a.target}`, sub: det, tone: "danger", group: "sales" };
    case "checkout": {
      const m = det.match(/#(\d+) ([\d.]+)/);
      return { ...base, Icon: Receipt, title: `Bill ${m ? "#" + m[1] : ""} paid`, sub: `${a.target}${m ? " · " + peso(+m[2]) : ""}`, tone: "ok", group: "sales" };
    }
    case "void-bill":
      return { ...base, Icon: Undo2, title: `Voided bill ${a.target}`, sub: det, tone: "danger", group: "sales" };
    case "open-shift":
      return { ...base, Icon: Wallet, title: "Opened shift", sub: `Starting cash ${peso(+det || 0)}`, tone: "ok", group: "staff" };
    case "close-shift": {
      const v = parseFloat(det.replace("variance ", "")) || 0;
      return { ...base, Icon: Wallet, title: "Closed shift", sub: v === 0 ? "Cash balanced" : `Cash ${v > 0 ? "over" : "short"} by ${peso(Math.abs(v))}`, tone: v === 0 ? "ok" : "danger", group: "staff" };
    }
    case "cash-move": {
      const n = parseFloat(det) || 0;
      return { ...base, Icon: Banknote, title: n >= 0 ? "Cash in" : "Cash out", sub: `${peso(Math.abs(n))}${det.includes(" ") ? " · " + det.slice(det.indexOf(" ") + 1) : ""}`, tone: "mute", group: "staff" };
    }
    case "reused-ref":
      return { ...base, Icon: Ban, title: "Reference number used again", sub: `${a.target} · ${det}`, tone: "danger", group: "sales" };
    case "guest-order":
      return { ...base, Icon: Receipt, title: `Phone order, ${a.target}`, sub: det, tone: "slate", group: "sales" };
    case "guest-reject":
      return { ...base, Icon: Ban, title: `Rejected a phone order, ${a.target}`, sub: det, tone: "danger", group: "sales" };
    case "discount":
      return { ...base, Icon: Receipt, title: "Gave a discount", sub: `${a.target} · ${det}`, tone: "amber", group: "sales" };
    case "remove-item":
    case "reduce-item":
      return { ...base, Icon: Ban, title: `${a.action === "remove-item" ? "Removed" : "Reduced"} ${a.target}`, sub: det, tone: "danger", group: "sales" };
    case "stock":
      return { ...base, Icon: Banknote, title: `Stock: ${a.target}`, sub: det, tone: "mute", group: "staff" };
    case "change-menu":
    case "change-rate":
    case "change-staff":
    case "change-settings":
    case "change-stock-item":
      return { ...base, Icon: RotateCcw, title: `Changed ${a.action.replace("change-", "").replace("-", " ")}: ${a.target}`, sub: det || undefined, tone: "slate", group: "staff" };
    default:
      return { ...base, Icon: a.action.includes("res") ? CalendarClock : Clock, title: `${a.action} ${a.target}`.trim(), sub: det || undefined, tone: "mute", group: "staff" };
  }
}

export function ago(at: number, now: number) {
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return new Date(at).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });
}

export function dayLabel(at: number, now: number) {
  const d0 = new Date(now).setHours(0, 0, 0, 0);
  const d1 = new Date(at).setHours(0, 0, 0, 0);
  if (d0 === d1) return "Today";
  if (d0 - d1 === 86400000) return "Yesterday";
  return new Date(at).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" });
}
