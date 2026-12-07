"use client";
import { useEffect, useState } from "react";
import { Check, ChevronRight, X } from "lucide-react";
import { useDB, openShift } from "@/lib/store";
import { accepted, accountOf } from "@/lib/payments";
import type { Role, Staff } from "@/lib/types";
import { Btn, Card, cx, PageHeader, Segmented } from "./ui";
import { MyTwoStep, useTwoStep } from "./AccountSecurity";

type Task = [title: string, steps: string];

const ORDERS: Task = ["A phone order needs confirming", "A yellow card shows the table and what was ordered. Ask the table \"Did you order this?\" Tap Confirm if yes, Reject if no. You are asked only once for each phone."];
const CALLS: Task = ["A table calls", "Tap \"I'm on it\" so others know, go to the table, then tap Done."];
const PAY: Task[] = [
  ["Take a payment", "Open the table, tap Take payment, choose how they pay. For GCash, Maya, QR Ph or bank, tap Show to guest, then type the reference number. Check the money in the shop's own app, never the guest's screenshot."],
  ["Start and end your shift", "Shift: count the drawer and open before the first payment. At the end, count again, type the totals from each payment app, then close."],
];
const TABLES: Task = ["Start a table", "Tables: tap a free table, choose Open time or Prepaid, type a name if you like, and start. When they finish, open it and end the game."];

const GUIDES: Record<Role, { name: string; job: string; tasks: Task[] }> = {
  waiter: { name: "Waiter", job: "Run the tables and bring orders. Payments are taken by the cashier.", tasks: [TABLES, ["Add an order", "Open the table or go to Orders, tap Add order, pick the items, then Send to bar and kitchen."], ORDERS, CALLS, ["Food is ready", "A green card appears. Take it to the table, then tap Served."]] },
  cashier: { name: "Cashier", job: "Run the counter: tables, payments and the cash drawer.", tasks: [PAY[1], TABLES, PAY[0], ORDERS, CALLS, ["Bookings", "Bookings: add the guest's name, time and table, or put them on the waitlist."]] },
  kitchen: { name: "Kitchen and bar", job: "Cook what comes in and keep the stock honest.", tasks: [["Make an order", "New orders appear on the Kitchen screen. Tap an order when it is ready, so the waiter is told."], ["Something ran out", "On the kitchen screen open the menu and mark it Sold out."], ["Waste, spills and staff meals", "Stock: tap Loss on the item, choose what happened and how much."], ["Deliveries and counting", "Stock: tap In when goods arrive. Tap Count and type what is really on the shelf."]] },
  setter: { name: "Setter", job: "Rack the balls and look after tables in play.", tasks: [["A table needs racking", "Your screen lists the tables calling. Rack, then tap Done."], ["Hear the calls", "Tap Turn on alerts and keep the app open."]] },
  manager: { name: "Manager", job: "Everything the counter does, plus stock, sales and settings.", tasks: [...PAY, ORDERS, ["Check the day", "Sales: At a glance for today, Profit for what earns, idle tables, slow orders and staff activity."], ["Check stock", "Count the shelf weekly in Stock, then open Variance to see what is missing in pesos."], ["Cancel something", "Voiding a game, item or bill asks for a manager PIN and a reason. All of it is logged."]] },
  owner: { name: "Owner", job: "Set the shop up, then watch the money.", tasks: [["Staff accounts", "Settings, Staff: add each person with their own password and role. Never share accounts, so the log shows who did what."], ["Prices and menu", "Settings, Rates and tables for the hourly price. Settings, Menu for food, recipes and costs."], ["Table QR codes", "Settings, Business: Print all table codes and put one on each table."], ["Check the day", "Sales for money and profit, Shift for cash differences, Stock, Variance for shortages."], ["Keep a backup", "Settings, Business: Download backup every week."], ["A staff member leaves", "Delete their account in Settings, Staff. Their devices are signed out."]] },
};
const ORDER: Role[] = ["owner", "manager", "cashier", "waiter", "kitchen", "setter"];

/** What still needs doing before the shop can run properly. */
function Setup({ go }: { go: (page: string) => void }) {
  const d = useDB();
  const { ids } = useTwoStep();
  const pins = d.staff.filter((s) => !s.passHash).length;
  const unready = accepted(d.settings).filter((m) => m.qr && !(accountOf(d.settings, m.id).qr && accountOf(d.settings, m.id).name)).map((m) => m.label);
  const items: { done: boolean; label: string; hint: string; page: string }[] = [
    { done: !pins, label: "Give everyone a password", hint: pins ? `${pins} accounts still sign in with a 4-digit PIN (Settings, Staff)` : "All accounts have one", page: "settings" },
    { done: d.staff.some((s) => s.role === "owner" && ids.includes(s.id)), label: "Protect the owner account", hint: "Turn on two-step sign-in below", page: "help" },
    { done: !unready.length, label: "Add your payment QR codes", hint: unready.length ? `Missing for ${unready.join(", ")} (Settings, Payments)` : "Ready", page: "settings" },
    { done: d.ingredients.length > 0, label: "Enter your stock", hint: "Stock: add ingredients and drinks with their cost", page: "stock" },
    { done: d.menu.some((m) => m.recipe?.length || m.cost !== undefined), label: "Add recipes or costs to the menu", hint: "Needed for profit and stock reports (Settings, Menu)", page: "settings" },
    { done: !!openShift(d), label: "Open a shift", hint: "Payments need an open shift", page: "shift" },
  ];
  const left = items.filter((i) => !i.done).length;
  return (
    <Card title="Getting the shop ready" hint={left ? `${left} left to do` : "All set"}>
      <ul className="divide-y divide-line/70">
        {items.map((i) => (
          <li key={i.label}>
            <button onClick={() => go(i.page)} className="flex w-full items-center gap-3 py-3 text-left">
              <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full border-2", i.done ? "border-ok bg-ok text-night" : "border-line")}>{i.done && <Check size={16} strokeWidth={3} />}</span>
              <span className="min-w-0 flex-1"><span className={cx("block font-semibold", i.done && "text-mute line-through")}>{i.label}</span><span className="block text-xs text-mute">{i.hint}</span></span>
              {!i.done && <ChevronRight size={18} className="shrink-0 text-mute" />}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Help({ user, go }: { user: Staff; go: (page: string) => void }) {
  const boss = user.role === "owner" || user.role === "manager";
  const [role, setRole] = useState<Role>(user.role);
  const guide = GUIDES[role];
  return (
    <div>
      <PageHeader title="Help" sub="How your job works in this app, step by step." />
      {boss && <div className="mb-4 max-w-full overflow-x-auto"><Segmented value={role} onChange={setRole} options={ORDER.map((r) => ({ id: r, label: GUIDES[r].name }))} /></div>}
      <div className="grid items-start gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Card title={guide.name} hint={guide.job}>
          <ol className="space-y-4">
            {guide.tasks.map(([title, steps], n) => (
              <li key={title} className="flex gap-3">
                <span className="num grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber font-display font-black text-night">{n + 1}</span>
                <span><span className="block font-bold">{title}</span><span className="block text-sm leading-relaxed text-mute">{steps}</span></span>
              </li>
            ))}
          </ol>
        </Card>
        <div className="space-y-4">
          {boss && <Setup go={go} />}
          <MyTwoStep user={user} />
          <Card title="Use it like a phone app" hint="Gives you an icon and a full screen.">
            <p className="text-sm text-mute"><b className="text-ink">Android:</b> in Chrome, open the menu (three dots) and tap Add to Home screen.<br /><b className="text-ink">iPhone:</b> in Safari, tap Share, then Add to Home Screen.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

/** Points a new person to their guide, once per account on each device. */
export function GuideBanner({ user, onOpen }: { user: Staff; onOpen: () => void }) {
  const [show, setShow] = useState(false);
  const key = "bb-guide-" + user.id;
  useEffect(() => setShow(!localStorage.getItem(key)), [key]);
  if (!show) return null;
  const close = () => { localStorage.setItem(key, "1"); setShow(false); };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber/50 bg-amber/10 p-3.5">
      <div className="min-w-[12rem] flex-1"><div className="font-bold">Welcome, {user.name}</div><p className="text-sm text-mute">New here? See how your job works in a few short steps.</p></div>
      <Btn v="primary" onClick={() => { close(); onOpen(); }}>Show me</Btn>
      <button aria-label="Dismiss" onClick={close} className="grid h-10 w-10 place-items-center rounded-xl text-mute hover:text-ink"><X size={18} /></button>
    </div>
  );
}
