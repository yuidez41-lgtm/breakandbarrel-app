/* eslint-disable @next/next/no-img-element */
"use client";
import { only } from "@/lib/input";
import { FEATURES } from "@/lib/features";
import { useState } from "react";
import { Building2, ClipboardList, Cpu, KeyRound, Plus, Tag, Users, UtensilsCrossed, Wifi, Trash2, Wallet, Smartphone } from "lucide-react";
import { useDB, actions } from "@/lib/store";
import { peso, timeCharge, fmtMins } from "@/lib/billing";
import { getSyncKey, setSyncKey, useSyncStatus } from "@/lib/syncClient";
import MenuEditor from "./MenuEditor";
import ConnectDevice from "./ConnectDevice";
import AppDownload from "./AppDownload";
import { Accepted, CARD_BRANDS, Mark } from "./PayBadges";
import { accepted, accountOf, METHODS, paymentOptions, withAccount } from "@/lib/payments";
import { FieldError } from "./pickers";
import { hashPassword, usernameOf, MIN_PASSWORD } from "@/lib/password";
import { PoolBall } from "./Floor";
import { toSmallPhoto } from "@/lib/photo";
import type { RatePlan, Role, Session, Staff } from "@/lib/types";
import { Btn, Card, Chip, cx, Field, inputCls, Modal, PageHeader } from "./ui";
import AgentPanel from "./AgentPanel";
import TableQrCodes from "./TableQrCodes";
import { AccountGate, OwnerOnly, useTwoStep } from "./AccountSecurity";
import ActivityFeed from "./ActivityFeed";

const TABS = [
  { id: "business", label: "Business", Icon: Building2, hint: "Name, receipt and discounts" },
  { id: "rates", label: "Rates and tables", Icon: Tag, hint: "Prices per hour and table setup" },
  { id: "menu", label: "Menu", Icon: UtensilsCrossed, hint: "Food, drinks and stock" },
  { id: "payments", label: "Payments", Icon: Wallet, hint: "What guests can pay with" },
  { id: "staff", label: "Staff", Icon: Users, hint: "Accounts, passwords and roles" },
  { id: "agent", label: "Barrel Agent", Icon: Cpu, hint: "Printer, drawer and table lights" },
  { id: "app", label: "Android app", Icon: Smartphone, hint: "Download for your phone" },
  { id: "log", label: "Activity log", Icon: ClipboardList, hint: "Everything that happened" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function Settings() {
  const [tab, setTab] = useState<TabId>("business");
  const tabs = TABS.filter((x) => x.id !== "menu" || FEATURES.orders);
  const cur = TABS.find((t) => t.id === tab)!;

  return (
    <div>
      <PageHeader title="Settings" sub="Set up the shop once. Changes apply to every device." />
      <div className="grid gap-5 lg:grid-cols-[14rem_1fr]">
        <nav className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap lg:flex-col lg:flex-nowrap">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={cx("flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold transition sm:gap-3 sm:px-3.5", tab === t.id ? "bg-amber/12 text-amber" : "text-mute hover:bg-surface hover:text-ink max-sm:bg-surface")}>
              <t.Icon size={18} />{t.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          <div className="mb-4"><h2 className="font-display text-xl font-extrabold">{cur.label}</h2><p className="text-sm text-mute">{cur.hint}</p></div>
          {tab === "business" && <Business />}
          {tab === "rates" && <Rates />}
          {tab === "menu" && <MenuEditor />}
          {tab === "payments" && <Payments />}
          {tab === "staff" && <AccountGate><StaffSettings /></AccountGate>}
          {tab === "agent" && <AgentPanel />}
          {tab === "app" && <AppDownload />}
          {tab === "log" && <div className="max-w-5xl"><ActivityFeed limit={300} detailed /></div>}
        </div>
      </div>
    </div>
  );
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-4 rounded-xl py-2 text-left">
      <span><span className="block text-sm font-semibold">{label}</span>{hint && <span className="block text-xs text-mute">{hint}</span>}</span>
      <span className={cx("relative h-7 w-12 shrink-0 rounded-full transition", on ? "bg-amber" : "bg-surface2")}><span className={cx("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", on ? "left-6" : "left-1")} /></span>
    </button>
  );
}

/** Number input that saves when you leave the field, so typing never fights the saved value. */
function Num({ value, onSave, className }: { value: number; onSave: (n: number) => void; className?: string }) {
  return <input key={value} className={cx(inputCls, "num", className)} inputMode="decimal" onInput={only.money} defaultValue={value} onBlur={(e) => { const n = parseFloat(e.target.value); onSave(Number.isFinite(n) ? n : 0); }} />;
}

function Business() {
  const d = useDB();
  const s = d.settings;
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <Card title="Business details" hint="Shown on receipts.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Business name"><input className={inputCls} value={s.businessName} onChange={(e) => actions.patchSettings({ businessName: e.target.value })} /></Field>
            <Field label="Phone"><input className={inputCls} inputMode="tel" onInput={only.phone} value={s.phone} onChange={(e) => actions.patchSettings({ phone: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Address or tagline"><input className={inputCls} value={s.address} onChange={(e) => actions.patchSettings({ address: e.target.value })} /></Field></div>
            <div className="sm:col-span-2"><Field label="Receipt footer"><input className={inputCls} value={s.receiptFooter} onChange={(e) => actions.patchSettings({ receiptFooter: e.target.value })} /></Field></div>
          </div>
        </Card>
        <Card title="Discounts and alerts">
          <Field label="Senior Citizen and PWD discount (%)"><Num className="max-w-32" value={s.scDiscountPct} onSave={(n) => actions.patchSettings({ scDiscountPct: Math.min(100, n) })} /></Field>
          <div className="mt-3 border-t border-line pt-2"><Toggle on={s.soundOn} onChange={(v) => actions.patchSettings({ soundOn: v })} label="Sound alerts" hint="Beep when a prepaid table has 10 and 5 minutes left." /></div>
        </Card>
        <TableQrCodes />
        <ConnectDevice />
        <SyncPanel />
        <Card title="Backup" hint="Every record in one file. It contains staff sign-in details, so keep it private.">
          <BackupButton />
        </Card>
        <OwnerOnly><Card title="Danger zone" hint="Clear test sales before opening for real, or reset everything back to the sample data.">
          <div className="flex flex-wrap gap-2"><ClearSalesButton /><ResetButton /></div>
        </Card></OwnerOnly>
      </div>
      <Card title="Receipt preview" className="h-fit">
        <div className="rounded-xl bg-white p-4 font-mono text-[11px] leading-snug text-black">
          <div className="text-center text-sm font-bold">{s.businessName}</div>
          <div className="text-center">{s.address}</div>
          {s.phone && <div className="text-center">{s.phone}</div>}
          <div className="my-1 text-center">ACKNOWLEDGEMENT RECEIPT</div>
          <div className="border-t border-dashed border-black/40 pt-1">Bill #00001 / Table 3</div>
          <div className="flex justify-between"><span>Table time (1h 0m)</span><span>150.00</span></div>
          <div className="flex justify-between"><span>2x San Miguel</span><span>140.00</span></div>
          <div className="mt-1 flex justify-between border-t border-dashed border-black/40 pt-1 text-sm font-bold"><span>TOTAL</span><span>290.00</span></div>
          <div className="mt-2 text-center">{s.receiptFooter}</div>
          <div className="mt-1 text-center text-[9px]">This is not an official receipt.</div>
        </div>
      </Card>
    </div>
  );
}

function Payments() {
  const d = useDB();
  const p = paymentOptions(d.settings);
  const save = (patch: Partial<typeof p>) => actions.patchSettings({ payments: { ...p, ...patch } });
  const on = accepted(d.settings).filter((m) => m.id !== "cash");
  const missing = (id: (typeof METHODS)[number]["id"]) => {
    if (id === "card") return p.cards.length ? "" : "choose the card brands";
    const a = accountOf(d.settings, id);
    return [!a.qr && "QR picture", !a.name && "account name"].filter(Boolean).join(" and ");
  };
  return (
    <div className="max-w-3xl space-y-4">
      <Card title="What you accept" hint="Checkout only offers what is switched on.">
        <Accepted settings={d.settings} className="!justify-start" />
        <div className="mt-4 divide-y divide-line border-t border-line">
          <div className="flex items-center justify-between py-3"><span className="flex items-center gap-3"><Mark id="cash" /><span className="text-sm font-semibold">Cash</span></span><Chip tone="ok">Always on</Chip></div>
          {METHODS.filter((m) => m.id !== "cash").map((m) => <Toggle key={m.id} on={!!p[m.id as "gcash"]} onChange={(v) => save({ [m.id]: v })} label={m.id === "card" ? "Debit and credit cards" : m.label} hint={m.hint} />)}
        </div>
        {p.card && (
          <div className="mt-3 flex flex-wrap gap-2">
            {CARD_BRANDS.map((c) => {
              const has = p.cards.includes(c.id);
              return <button key={c.id} onClick={() => save({ cards: has ? p.cards.filter((x) => x !== c.id) : [...p.cards, c.id] })} aria-pressed={has} className={cx("flex min-h-12 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition", has ? "border-amber bg-amber/10" : "border-line opacity-60")}><Mark id={c.id} />{c.label}</button>;
            })}
          </div>
        )}
      </Card>
      {on.length > 0 && (
        <Card title="Setup checklist" hint="Get each account from the provider in the business's own name, then add it here.">
          <ul className="space-y-2 text-sm">
            {on.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{m.label}</span>
                {missing(m.id) ? <Chip tone="amber">Missing: {missing(m.id)}</Chip> : <Chip tone="ok">Ready</Chip>}
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-line pt-3 text-xs text-mute">Before opening, send a small test payment to each QR and check that it arrives in the right account.</p>
        </Card>
      )}
      {on.filter((m) => m.qr).map((m) => {
        const a = accountOf(d.settings, m.id);
        const set = (patch: Parameters<typeof withAccount>[2]) => save(withAccount(p, m.id, patch));
        return (
          <Card key={m.id} title={`Your ${m.label}`} hint="Shown at checkout so the guest can scan and pay.">
            <div className="flex flex-wrap items-start gap-4">
              <label className="grid h-44 w-44 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-2xl border border-dashed border-line bg-night text-center text-sm font-semibold text-mute hover:text-amber">
                {a.qr ? <img src={a.qr} alt={`Shop ${m.label} QR`} className="h-full w-full object-contain" /> : <span className="px-3">Add a picture of your {m.label} QR</span>}
                <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { try { set({ qr: await toSmallPhoto(file, 600) }); } catch {} } }} />
              </label>
              <div className="min-w-[14rem] flex-1 space-y-3">
                <Field label="Account name"><input key={a.name} className={inputCls} maxLength={60} defaultValue={a.name ?? ""} onBlur={(e) => set({ name: e.target.value.trim() })} /></Field>
                {m.id !== "qrph" && <Field label={m.id === "bank" ? "Bank and account number" : `${m.label} number`}><input key={a.number} className={inputCls} maxLength={40} inputMode={m.id === "bank" ? "text" : "tel"} onInput={m.id === "bank" ? undefined : only.phone} defaultValue={a.number ?? ""} onBlur={(e) => set({ number: e.target.value.trim() })} /></Field>}
                {a.qr && <button className="text-xs font-semibold text-danger" onClick={() => set({ qr: undefined })}>Remove QR picture</button>}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function BackupButton() {
  const d = useDB();
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: "application/json" }));
    a.download = `break-and-barrel-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return <Btn onClick={save}>Download backup</Btn>;
}

function ClearSalesButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn onClick={() => setOpen(true)}>Clear test sales</Btn>
      {open && (
        <Modal title="Clear test sales?" onClose={() => setOpen(false)}>
          <p className="mb-4 text-sm">This permanently deletes all bills, sessions, orders, bookings, shifts and activity history on every connected device, and bill numbers start again at 1. Menu, prices, rates, tables, staff and settings stay. It cannot be undone.</p>
          <div className="flex gap-2"><Btn className="flex-1" onClick={() => setOpen(false)}>Cancel</Btn><Btn v="danger" className="flex-1" onClick={() => { actions.clearSales(); setOpen(false); }}>Yes, clear</Btn></div>
        </Modal>
      )}
    </>
  );
}

function ResetButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn v="danger" onClick={() => setOpen(true)}><Trash2 size={16} className="mr-1.5 inline -mt-0.5" />Reset everything</Btn>
      {open && (
        <Modal title="Reset everything?" onClose={() => setOpen(false)}>
          <p className="mb-4 text-sm">This permanently deletes all sales, sessions, staff and settings on every connected device. It cannot be undone.</p>
          <div className="flex gap-2"><Btn className="flex-1" onClick={() => setOpen(false)}>Cancel</Btn><Btn v="danger" className="flex-1" onClick={() => { actions.resetAll(); setOpen(false); }}>Yes, erase</Btn></div>
        </Modal>
      )}
    </>
  );
}

function SyncPanel() {
  const s = useSyncStatus();
  const [k, setK] = useState(getSyncKey());
  const tone = s.state === "online" ? "ok" : s.state === "offline" ? "danger" : s.state === "off" ? "mute" : "amber";
  return (
    <Card title="Device sync" hint="Keeps the cashier PC, phones and TV in step." action={<Chip tone={tone}><Wifi size={13} />{s.state === "online" ? "Connected" : s.state === "offline" ? "Offline" : s.state === "off" ? "This device only" : s.state === "locked" ? "Wrong or missing key" : "Connecting"}</Chip>}>
      {s.state === "off" && <p className="mb-3 text-sm text-amber">No online database is connected, so everything is saved only in this browser.</p>}
      <p className="mb-3 text-sm text-mute">{s.pending ? `${s.pending} changes are waiting to send. ` : "Everything is saved. "}{s.lastSync ? `Last sync ${new Date(s.lastSync).toLocaleTimeString("en-PH")}.` : ""}</p>
      <Field label="Shop sync key (only needed once per device)">
        <div className="flex gap-2"><div className="relative flex-1"><KeyRound size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className={cx(inputCls, "pl-9")} type="password" value={k} onChange={(e) => setK(e.target.value)} /></div><Btn onClick={() => setSyncKey(k)}>Save</Btn></div>
      </Field>
    </Card>
  );
}

function Rates() {
  const d = useDB();
  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex items-center justify-between"><h3 className="font-display font-extrabold">Rate plans</h3>
          <Btn size="sm" onClick={() => actions.upsertRatePlan({ id: "rp" + Date.now(), name: "New plan", hourlyRate: 150, minimumMins: 60, roundingMins: 1, graceMins: 0, v: 2 })}><Plus size={15} className="mr-1 inline -mt-0.5" />Add plan</Btn></div>
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{d.ratePlans.map((p) => <RateCard key={p.id} p={p} />)}</div>
      </div>
      <div>
        <div className="mb-3 flex items-center justify-between"><h3 className="font-display font-extrabold">Tables</h3><Btn size="sm" onClick={() => actions.addTable()}><Plus size={15} className="mr-1 inline -mt-0.5" />Add table</Btn></div>
        <p className="mb-3 text-sm text-mute">Rename a table by typing in its box. The rate sets what that table costs per hour.</p>
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {d.tables.map((t) => {
            const plan = d.ratePlans.find((p) => p.id === t.ratePlanId);
            return (
              <div key={t.id} className="rounded-3xl border border-line bg-surface p-4">
                <div className="flex items-center gap-3">
                  <PoolBall n={t.number} className="h-12 w-12" />
                  <label className="min-w-0 flex-1">
                    <span className="mb-1 block text-[11px] font-bold uppercase tracking-[.14em] text-mute">Table name</span>
                    <input key={t.name} className={cx(inputCls, "min-h-11 py-1.5 font-semibold")} defaultValue={t.name} onBlur={(e) => e.target.value.trim() && actions.patchTable(t.id, { name: e.target.value.trim() })} />
                  </label>
                </div>
                <span className="mb-1.5 mt-3 block text-[11px] font-bold uppercase tracking-[.14em] text-mute">Rate{plan ? `, ${peso(plan.hourlyRate).replace(".00", "")} per hour` : ""}</span>
                <div className="flex flex-wrap gap-1.5">
                  {d.ratePlans.map((p) => (
                    <button key={p.id} onClick={() => actions.setTablePlan(t.id, p.id)} aria-pressed={t.ratePlanId === p.id} className={cx("min-h-10 rounded-xl border px-3.5 text-sm font-semibold transition", t.ratePlanId === p.id ? "border-amber bg-amber/10 text-amber" : "border-line text-mute hover:text-ink")}>{p.name}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function RateCard({ p }: { p: RatePlan }) {
  const save = (patch: Partial<RatePlan>) => actions.upsertRatePlan({ ...p, ...patch });
  const example = (mins: number) => {
    const s: Session = { id: "x", tableId: "x", startedAt: 0, endedAt: mins * 60000, pauses: [], mode: "open", prepaidMins: 0, prepaidPaid: 0, plan: p, customer: "", status: "ended" };
    return timeCharge(s, mins * 60000).amount;
  };
  return (
    <Card>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><Field label="Plan name"><input key={p.name} className={inputCls} defaultValue={p.name} onBlur={(e) => e.target.value.trim() && save({ name: e.target.value.trim() })} /></Field></div>
        <div className="col-span-2"><Field label="Price per hour (peso)"><Num className="text-xl font-bold" value={p.hourlyRate} onSave={(n) => save({ hourlyRate: n })} /></Field></div>
        <Field label="Minimum (min)"><Num value={p.minimumMins} onSave={(n) => save({ minimumMins: n })} /></Field>
        <Field label="Round up to (min)"><Num value={p.roundingMins} onSave={(n) => save({ roundingMins: Math.max(1, n) })} /></Field>
        <div className="col-span-2"><Field label="Grace period (min)"><Num value={p.graceMins} onSave={(n) => save({ graceMins: n })} /></Field></div>
      </div>
      <div className="mt-4 rounded-xl bg-night p-3">
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[.14em] text-mute">What guests pay</div>
        {[20, 65, 100].map((m) => <div key={m} className="flex justify-between text-sm"><span className="text-mute">Plays {fmtMins(m)}</span><span className="num font-semibold">{peso(example(m))}</span></div>)}
      </div>
      <p className="mt-2 text-xs text-mute">Running tables keep the rate they started with.</p>
    </Card>
  );
}

const ROLE_TONE: Record<Role, "amber" | "violet" | "slate" | "mute"> = { owner: "amber", manager: "violet", cashier: "slate", waiter: "mute", setter: "amber", kitchen: "violet" };
const ROLE_HINT: Record<Role, string> = { owner: "Everything", manager: "Sales, settings, voids", cashier: "Tables, history, payments", waiter: "Tables and orders, no payments", setter: "Rack and call requests", kitchen: "Food and drink orders" };

function StaffSettings() {
  const d = useDB();
  const twoStep = useTwoStep();
  const [edit, setEdit] = useState<Staff | null>(null);
  return (
    <div>
      <Btn v="primary" className="mb-4" onClick={() => setEdit({ id: "s" + Date.now(), name: "", role: "waiter", pin: "" })}><Plus size={16} className="mr-1.5 inline -mt-0.5" />Add staff</Btn>
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {d.staff.map((x) => (
          <button key={x.id} onClick={() => setEdit(x)} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left transition hover:border-amber">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-amber font-display text-lg font-black text-night">{x.name.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0 flex-1"><div className="truncate font-semibold">{x.name}</div><div className="truncate text-xs text-mute">Signs in as <b className="text-ink/90">{usernameOf(x)}</b></div><div className="text-xs text-mute">{ROLE_HINT[x.role]}</div>{!x.passHash && <div className="mt-0.5 text-[11px] font-semibold text-ember">Password is still the PIN: cannot connect a new device</div>}{twoStep.ids.includes(x.id) && <div className="mt-0.5 text-[11px] font-semibold text-ok">Two-step sign-in is on</div>}</div>
            <Chip tone={ROLE_TONE[x.role]}>{x.role[0].toUpperCase() + x.role.slice(1)}</Chip>
          </button>
        ))}
      </div>
      <p className="mt-4 max-w-xl text-sm text-mute">Give each person a password of 8 characters or more. With it they can sign in on any new device, which connects by itself. Changing a password signs their devices out. Owner and manager PINs approve voids.</p>
      {edit && <Modal title={d.staff.some((s) => s.id === edit.id) ? "Edit staff" : "New staff"} onClose={() => setEdit(null)}><StaffForm x={edit} onDone={() => setEdit(null)} exists={d.staff.some((s) => s.id === edit.id)} />{twoStep.ids.includes(edit.id) && <OwnerOnly><Btn className="mt-3 w-full" onClick={() => void twoStep.reset(edit.id)}>Lost phone: turn off their two-step sign-in</Btn></OwnerOnly>}{twoStep.error && <p className="mt-2 text-sm text-danger">{twoStep.error}</p>}</Modal>}
    </div>
  );
}

function StaffForm({ x, onDone, exists }: { x: Staff; onDone: () => void; exists: boolean }) {
  const d = useDB();
  const [v, setV] = useState({ ...x, username: x.username ?? (x.name ? usernameOf(x) : "") });
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const save = () => {
    const username = usernameOf({ name: v.name, username: v.username });
    if (!v.name.trim()) return setError("Type the person's name.");
    if (d.staff.some((s) => s.id !== v.id && usernameOf(s) === username)) return setError("Someone else already uses that username.");
    if (password && password.length < MIN_PASSWORD) return setError(`The password needs at least ${MIN_PASSWORD} characters.`);
    if (v.pin.length !== 4) return setError("The PIN needs 4 digits.");
    if (d.staff.some((s) => s.id !== v.id && s.pin === v.pin)) return setError("Someone else already uses that PIN.");
    actions.upsertStaff({ ...v, name: v.name.trim(), username, passHash: password ? hashPassword(v.id, password) : v.passHash });
    onDone();
  };
  return (
    <div className="space-y-3">
      <Field label="Name"><input autoFocus className={inputCls} value={v.name} onChange={(e) => { setV({ ...v, name: e.target.value }); setError(""); }} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Username"><input className={inputCls} autoCapitalize="none" spellCheck={false} placeholder={v.name ? usernameOf({ name: v.name }) : "e.g. mark"} value={v.username} onChange={(e) => { setV({ ...v, username: e.target.value.toLowerCase().replace(/\s+/g, "") }); setError(""); }} /></Field>
        <Field label={exists ? "New password" : "Password"}><input className={inputCls} type="password" autoComplete="new-password" placeholder={v.passHash ? "Leave blank to keep" : "Until set, the PIN is used"} value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} /></Field>
      </div>
      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-mute">Role</div>
        <div className="grid grid-cols-2 gap-2">{(["owner", "manager", "cashier", "waiter", "setter", "kitchen"] as Role[]).map((r) => (
          <button key={r} type="button" onClick={() => setV({ ...v, role: r })} className={cx("rounded-xl border p-2.5 text-left transition", v.role === r ? "border-amber bg-amber/10" : "border-line")}><div className="text-sm font-semibold capitalize">{r}</div><div className="text-[11px] text-mute">{ROLE_HINT[r]}</div></button>
        ))}</div>
      </div>
      <Field label="4-digit PIN (for approving voids)"><input className={cx(inputCls, "num tracking-[.4em]")} inputMode="numeric" onInput={only.whole} maxLength={4} value={v.pin} onChange={(e) => { setV({ ...v, pin: e.target.value.replace(/\D/g, "") }); setError(""); }} /></Field>
      <FieldError>{error}</FieldError>
      <div className="flex gap-2">
        {exists && <Btn v="danger" onClick={() => { actions.deleteStaff(x.id); onDone(); }}>Delete</Btn>}
        <Btn v="primary" className="flex-1" onClick={save}>Save</Btn>
      </div>
    </div>
  );
}
