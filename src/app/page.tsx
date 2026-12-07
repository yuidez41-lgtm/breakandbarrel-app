"use client";
import { useEffect, useRef, useState } from "react";
import { ChefHat, CircleHelp, LogOut, Package, Tv, Vault, WifiOff, type LucideIcon } from "lucide-react";
import { IconBookings, IconHistory, IconMore, IconOrders, IconSales, IconSettings, IconTables } from "@/components/NavIcons";
import { dayKey, logout, useDB } from "@/lib/store";
import Login from "@/components/Login";
import { getSyncKey, isDeviceToken, useSyncStatus } from "@/lib/syncClient";
import { useUser } from "@/lib/useUser";
import { beep, Btn, cx, Modal, Toast, useNow } from "@/components/ui";
import { Ball, Logo, LogoMark } from "@/components/Logo";
import Floor from "@/components/Floor";
import SetterBoard from "@/components/SetterBoard";
import StationBoard from "@/components/StationBoard";
import History from "@/components/History";
import Sales from "@/components/Sales";
import Settings from "@/components/Settings";
// Orders, Reservations and Shift are switched on and off in lib/features.
import Orders, { pendingCount } from "@/components/Orders";
import Reservations from "@/components/Reservations";
import Shift from "@/components/Shift";
import Stock from "@/components/Stock";
import Help, { GuideBanner } from "@/components/Help";
import { SyncBadge } from "@/components/SyncRunner";
import { FEATURES } from "@/lib/features";
import StaffAlerts, { AlertsToggle } from "@/components/StaffAlerts";
import { vibrate } from "@/lib/alerts";
import type { Role } from "@/lib/types";

type NavItem = { id: string; label: string; Icon: LucideIcon | typeof Ball | typeof IconTables; roles: Role[]; show?: boolean };
const ALL: Role[] = ["owner", "manager", "cashier", "waiter"];
const SET: Role[] = ["setter"];
const COOK: Role[] = ["kitchen"];
const STAFF: Role[] = ["owner", "manager", "cashier"];
const BOSS: Role[] = ["owner", "manager"];
const NAV: NavItem[] = [
  { id: "floor", label: "Tables", Icon: IconTables, roles: ALL },
  { id: "setter", label: "Racks", Icon: Ball, roles: SET },
  { id: "kitchen", label: "Kitchen", Icon: ChefHat, roles: COOK },
  { id: "orders", label: "Orders", Icon: IconOrders, roles: ALL, show: FEATURES.orders },
  { id: "book", label: "Bookings", Icon: IconBookings, roles: STAFF, show: FEATURES.bookings },
  { id: "shift", label: "Shift", Icon: Vault, roles: STAFF, show: FEATURES.shift },
  { id: "stock", label: "Stock", Icon: Package, roles: ["owner", "manager", "kitchen"], show: FEATURES.orders },
  { id: "history", label: "History", Icon: IconHistory, roles: STAFF },
  { id: "sales", label: "Sales", Icon: IconSales, roles: BOSS },
  { id: "settings", label: "Settings", Icon: IconSettings, roles: BOSS },
  { id: "help", label: "Help", Icon: CircleHelp, roles: ["owner", "manager", "cashier", "waiter", "setter", "kitchen"] },
];
const SCREENS = [
  { href: "/kitchen", label: "Kitchen screen", Icon: ChefHat },
  { href: "/tv", label: "TV wall", Icon: Tv },
];

/** Beeps and says which table when an order arrives from a table tablet. */
function useTabletAlert(on: boolean) {
  const d = useDB();
  const seen = useRef<Set<string> | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const items = d.orders.flatMap((o) => o.items.filter((i) => i.kiosk).map((i) => ({ o, i })));
    const first = seen.current === null;
    const known = (seen.current ??= new Set());
    const fresh = items.filter((x) => !known.has(x.i.id));
    fresh.forEach((x) => known.add(x.i.id));
    // anything already there when the screen opened, or synced late, is not announced
    if (first || !on || !fresh.some((x) => Date.now() - x.i.at < 120_000)) return;
    const { o } = fresh[fresh.length - 1];
    const tableId = d.sessions.find((s) => s.id === o.sessionId)?.tableId ?? d.tabs.find((t) => t.id === o.tabId)?.tableId;
    setMsg(`New tablet order: ${d.tables.find((t) => t.id === tableId)?.name ?? "a table"}`);
    if (d.settings.soundOn) beep(3);
    vibrate();
  }, [d, on]);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 6000);
    return () => clearTimeout(t);
  }, [msg]);
  return msg;
}

export default function Home() {
  const user = useUser();
  const d = useDB();
  const now = useNow(15000);
  const [page, setPage] = useState("floor");
  const [more, setMore] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const orderAlert = useTabletAlert(!!user);

  const sync = useSyncStatus();
  useEffect(() => {
    if (user && sync.state === "locked" && isDeviceToken(getSyncKey())) { setPage("floor"); logout(); }
  }, [user, sync.state]);

  if (!ready) return <main className="min-h-dvh bg-night" />;
  if (!user) return <Login onDone={() => setPage("floor")} />;

  const nav = NAV.filter((n) => n.show !== false && n.roles.includes(user.role));
  const cur = nav.find((n) => n.id === page) ? page : nav[0]?.id ?? "floor";

  const today = dayKey(now);
  const badges: Record<string, number> = {
    orders: pendingCount(d),
    book: d.reservations.filter((r) => r.status === "waitlist" || (r.status === "booked" && (r.date ?? today) <= today)).length,
  };
  const signOut = () => { setPage("floor"); logout(); };
  // a phone shows the four most used screens; the rest sit under "More"
  const PHONE = ["floor", "orders", "book", "sales", "history", "setter", "kitchen", "settings", "shift", "stock", "help"];
  const tabs = [...nav].sort((a, b) => PHONE.indexOf(a.id) - PHONE.indexOf(b.id)).slice(0, 4);
  const extra = nav.filter((n) => !tabs.includes(n));

  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_at_top,rgba(245,165,36,.07),transparent_45%)] md:pl-[5.5rem] xl:pl-64">
      {/* ---------- sidebar (tablet and desktop) ---------- */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[5.5rem] flex-col border-r border-line bg-[linear-gradient(180deg,#1c1a17,#121213_40%)] md:flex xl:w-64">
        <button onClick={() => setPage("floor")} aria-label={d.settings.businessName} className="flex h-24 shrink-0 items-center justify-center px-2">
          <span className="hidden xl:block"><Logo className="h-16" /></span>
          <span className="xl:hidden"><LogoMark size={40} /></span>
        </button>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          {nav.map((n) => (
            <button
              key={n.id}
              onClick={() => setPage(n.id)}
              aria-current={cur === n.id ? "page" : undefined}
              className={cx(
                "relative flex w-full flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-[11px] font-bold transition xl:flex-row xl:gap-3 xl:px-4 xl:py-3 xl:text-[15px]",
                cur === n.id ? "bg-amber text-night shadow-[0_0_24px_rgba(245,165,36,.35)]" : "text-ink/70 hover:bg-surface2 hover:text-ink"
              )}
            >
              <n.Icon size={21} />
              <span>{n.label}</span>
              {badges[n.id] > 0 && <span className={cx("num absolute right-1.5 top-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-black xl:static xl:ml-auto", cur === n.id ? "bg-night text-amber" : "bg-ember text-white")}>{badges[n.id]}</span>}
            </button>
          ))}

          <div className="!mt-4 space-y-1 border-t border-line pt-3">
            <div className="hidden px-4 pb-1 text-[10px] font-bold uppercase tracking-[.18em] text-mute xl:block">Other screens</div>
            {SCREENS.map((x) => (
              <a key={x.href} href={x.href} target="_blank" rel="noreferrer" className="flex flex-col items-center gap-1 rounded-2xl px-1 py-2 text-center text-[11px] font-semibold text-mute transition hover:bg-surface2 hover:text-ink xl:flex-row xl:gap-3 xl:px-4 xl:text-sm">
                <x.Icon size={19} />{x.label}
              </a>
            ))}
          </div>
        </nav>

        <div className="space-y-2 border-t border-line p-3">
          <div className="hidden px-1 leading-tight xl:block">
            <div className="num font-display text-2xl font-black">{new Date(now).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}</div>
            <div className="text-xs text-mute">{new Date(now).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" })}</div>
          </div>
          <AlertsToggle short className="w-full" />
          <SyncBadge className="w-full justify-center text-center !text-[10px] xl:!text-xs" />
          <button onClick={signOut} title="Switch user" aria-label={`Signed in as ${user.name}. Switch user`} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-surface p-2 transition hover:bg-surface2 xl:justify-start">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber font-display font-black text-night">{user.name.slice(0, 1).toUpperCase()}</span>
            <span className="hidden min-w-0 flex-1 text-left leading-tight xl:block">
              <span className="block truncate text-sm font-bold">{user.name}</span>
              <span className="block text-[11px] capitalize text-mute">{user.role}</span>
            </span>
            <LogOut size={16} className="hidden text-mute xl:block" />
          </button>
        </div>
      </aside>

      {/* ---------- phone top bar ---------- */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-night/95 px-3 backdrop-blur md:hidden">
        <button onClick={() => setPage("floor")} aria-label={d.settings.businessName} className="mr-auto"><Logo className="h-9" /></button>
        <SyncBadge dot />
        <AlertsToggle short className="h-10 w-10 !px-0" />
      </header>

      <main className="p-3 pb-28 sm:p-4 md:pb-8 lg:px-6 lg:pt-6">
        {sync.state === "locked" && (
          <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-danger/60 bg-danger/15 p-4">
            <WifiOff size={26} className="shrink-0 text-danger" />
            <div className="min-w-[12rem] flex-1">
              <div className="font-bold">This device is not connected to the shop</div>
              <p className="text-sm text-mute">What you do here is not shared with the other devices. Sign in again with your password to connect it.</p>
            </div>
            <Btn v="primary" onClick={signOut}>Connect now</Btn>
          </div>
        )}
        {cur !== "help" && <GuideBanner key={user.id} user={user} onOpen={() => setPage("help")} />}
        {cur === "help" && <Help user={user} go={setPage} />}
        {cur === "floor" && <Floor />}
        {cur === "setter" && <SetterBoard />}
        {cur === "kitchen" && <StationBoard />}
        {cur === "orders" && <Orders />}
        {cur === "book" && <Reservations />}
        {cur === "shift" && <Shift />}
        {cur === "stock" && <Stock />}
        {cur === "history" && <History />}
        {cur === "sales" && <Sales />}
        {cur === "settings" && <Settings />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {tabs.map((n) => (
          <button key={n.id} onClick={() => setPage(n.id)} aria-current={cur === n.id ? "page" : undefined} className={cx("relative flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold", cur === n.id ? "text-amber" : "text-mute")}>
            <n.Icon size={23} />{n.label}
            {badges[n.id] > 0 && <span className="num absolute left-1/2 top-1.5 ml-2 grid h-4 min-w-4 place-items-center rounded-full bg-ember px-1 text-[10px] font-black text-white">{badges[n.id]}</span>}
          </button>
        ))}
        <button onClick={() => setMore(true)} className={cx("flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold", extra.some((n) => n.id === cur) ? "text-amber" : "text-mute")}>
          <IconMore size={23} />More
        </button>
      </nav>
      {more && (
        <Modal title={user.name} onClose={() => setMore(false)}>
          <div className="grid grid-cols-3 gap-2">
            {extra.map((n) => (
              <button key={n.id} onClick={() => { setPage(n.id); setMore(false); }} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl bg-night text-sm font-semibold"><n.Icon size={24} className="text-amber" />{n.label}</button>
            ))}
            {SCREENS.map((x) => (
              <a key={x.href} href={x.href} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl bg-night text-center text-sm font-semibold"><x.Icon size={24} className="text-mute" />{x.label}</a>
            ))}
          </div>
          <Btn v="ghost" className="mt-3 w-full" onClick={() => { setMore(false); signOut(); }}><LogOut size={16} className="mr-2 inline -mt-0.5" />Sign out</Btn>
        </Modal>
      )}
      <Toast msg={orderAlert} />
      <StaffAlerts user={user} />
    </div>
  );
}
