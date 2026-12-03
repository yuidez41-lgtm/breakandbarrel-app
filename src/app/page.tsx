"use client";
import { useEffect, useState } from "react";
import { Banknote, Hammer, History as HistoryIcon, LogOut, Settings as Cog, Tv, type LucideIcon } from "lucide-react";
import { loginPin, logout, useDB } from "@/lib/store";
import { useUser } from "@/lib/useUser";
import { cx, PinPad, useNow } from "@/components/ui";
import { Ball, Logo, LogoMark, LogoNeon } from "@/components/Logo";
import Floor from "@/components/Floor";
import History from "@/components/History";
import Sales from "@/components/Sales";
import Settings from "@/components/Settings";
import ComingSoon from "@/components/ComingSoon";
// Orders, Reservations and Shift stay in the codebase and return when switched on in lib/features.
import Orders from "@/components/Orders";
import Reservations from "@/components/Reservations";
import Shift from "@/components/Shift";
import { SyncBadge } from "@/components/SyncRunner";
import { FEATURES } from "@/lib/features";
import type { Role } from "@/lib/types";

type NavItem = { id: string; label: string; Icon: LucideIcon | typeof Ball; roles: Role[]; show?: boolean; soon?: boolean };
const ALL: Role[] = ["owner", "manager", "cashier", "waiter"];
const STAFF: Role[] = ["owner", "manager", "cashier"];
const BOSS: Role[] = ["owner", "manager"];
const NAV: NavItem[] = [
  { id: "floor", label: "Tables", Icon: Ball, roles: ALL },
  { id: "orders", label: "Orders", Icon: Ball, roles: ALL, show: FEATURES.orders },
  { id: "book", label: "Bookings", Icon: Ball, roles: STAFF, show: FEATURES.bookings },
  { id: "shift", label: "Shift", Icon: Banknote, roles: STAFF, show: FEATURES.shift },
  { id: "history", label: "History", Icon: HistoryIcon, roles: STAFF },
  { id: "sales", label: "Sales", Icon: Banknote, roles: BOSS },
  { id: "settings", label: "Settings", Icon: Cog, roles: BOSS },
  { id: "soon", label: "Coming soon", Icon: Hammer, roles: ALL, show: !(FEATURES.orders && FEATURES.bookings && FEATURES.shift), soon: true },
];

export default function Home() {
  const user = useUser();
  const d = useDB();
  const now = useNow(15000);
  const [page, setPage] = useState("floor");
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  if (!ready) return <main className="min-h-dvh bg-night" />;
  if (!user) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[radial-gradient(ellipse_at_top,rgba(245,165,36,.16),transparent_55%),radial-gradient(ellipse_at_bottom,rgba(232,100,27,.08),transparent_50%)] p-6">
        <div className="w-full max-w-md">
          <div className="mb-6"><LogoNeon className="shadow-[0_0_60px_rgba(245,165,36,.25)]" /></div>
          <div className="rounded-3xl border border-line bg-surface/80 p-6 backdrop-blur">
            <PinPad label="Enter your 4-digit PIN" error={err} onSubmit={(p) => { setPage("floor"); setErr(loginPin(p) ? "" : "Wrong PIN"); }} />
          </div>
        </div>
      </main>
    );
  }

  const nav = NAV.filter((n) => n.show !== false && n.roles.includes(user.role));
  const cur = nav.find((n) => n.id === page) ? page : "floor";

  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_at_top,rgba(245,165,36,.07),transparent_45%)]">
      <header className="sticky top-0 z-30 border-b border-line bg-night/90 backdrop-blur">
        <div className="flex h-[4.5rem] items-center gap-3 px-4 lg:px-6">
          <button onClick={() => setPage("floor")} aria-label={d.settings.businessName} className="shrink-0">
            <span className="hidden sm:block"><Logo className="h-12" /></span>
            <span className="sm:hidden"><LogoMark size={40} /></span>
          </button>

          <nav className="mx-auto hidden items-center gap-1 rounded-2xl border border-line bg-surface p-1 md:flex">
            {nav.map((n) => (
              <button
                key={n.id}
                onClick={() => setPage(n.id)}
                aria-current={cur === n.id ? "page" : undefined}
                className={cx(
                  "flex min-h-12 items-center gap-2 rounded-xl px-3.5 text-[15px] font-bold transition lg:px-5",
                  cur === n.id ? "bg-amber text-night shadow-[0_0_20px_rgba(245,165,36,.35)]" : n.soon ? "text-mute/70 hover:bg-surface2 hover:text-ink" : "text-ink/80 hover:bg-surface2 hover:text-ink"
                )}
              >
                <n.Icon size={19} />
                <span className={cx(n.soon && "hidden xl:inline")}>{n.label}</span>
              </button>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
            <div className="hidden text-right leading-tight xl:block">
              <div className="num font-display text-lg font-black">{new Date(now).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}</div>
              <div className="text-[11px] text-mute">{new Date(now).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })}</div>
            </div>
            <SyncBadge />
            <a href="/tv" target="_blank" rel="noreferrer" aria-label="Open the TV wall" title="TV wall" className="hidden h-11 w-11 place-items-center rounded-xl bg-surface text-mute transition hover:text-ink sm:grid"><Tv size={19} /></a>
            <button onClick={() => { setPage("floor"); logout(); }} title="Switch user" aria-label={`Signed in as ${user.name}. Switch user`} className="flex h-11 items-center gap-2 rounded-xl bg-surface pl-1.5 pr-3 transition hover:bg-surface2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-amber font-display font-black text-night">{user.name.slice(0, 1).toUpperCase()}</span>
              <span className="hidden text-sm font-semibold lg:inline">{user.name}</span>
              <LogOut size={16} className="text-mute" />
            </button>
          </div>
        </div>
      </header>

      <main className="p-4 pb-28 md:pb-6 lg:px-6">
        {cur === "floor" && <Floor />}
        {cur === "orders" && <Orders />}
        {cur === "book" && <Reservations />}
        {cur === "shift" && <Shift />}
        {cur === "history" && <History />}
        {cur === "sales" && <Sales />}
        {cur === "settings" && <Settings />}
        {cur === "soon" && <ComingSoon onBack={() => setPage("floor")} />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {nav.map((n) => (
          <button key={n.id} onClick={() => setPage(n.id)} className={cx("flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold", cur === n.id ? "text-amber" : "text-mute")}>
            <n.Icon size={21} />{n.soon ? "Soon" : n.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
