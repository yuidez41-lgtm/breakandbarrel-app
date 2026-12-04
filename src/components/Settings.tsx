"use client";
import { FEATURES } from "@/lib/features";
import { useMemo, useState } from "react";
import { Building2, ClipboardList, Cpu, KeyRound, Plus, Search, Tag, Users, UtensilsCrossed, Wifi, Trash2 } from "lucide-react";
import { useDB, actions } from "@/lib/store";
import { peso, timeCharge, fmtMins } from "@/lib/billing";
import { getSyncKey, setSyncKey, useSyncStatus } from "@/lib/syncClient";
import { FoodArt } from "./FoodArt";
import { toSmallPhoto } from "@/lib/photo";
import type { MenuItem, RatePlan, Role, Session, Staff } from "@/lib/types";
import { Btn, Card, Chip, cx, Field, inputCls, Modal, PageHeader } from "./ui";
import AgentPanel from "./AgentPanel";
import ActivityFeed from "./ActivityFeed";

const TABS = [
  { id: "business", label: "Business", Icon: Building2, hint: "Name, receipt and discounts" },
  { id: "rates", label: "Rates and tables", Icon: Tag, hint: "Prices per hour and table setup" },
  { id: "menu", label: "Menu", Icon: UtensilsCrossed, hint: "Food, drinks and stock" },
  { id: "staff", label: "Staff", Icon: Users, hint: "People, roles and PINs" },
  { id: "agent", label: "Barrel Agent", Icon: Cpu, hint: "Printer, drawer and table lights" },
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
        <nav className="flex gap-1.5 overflow-x-auto lg:flex-col lg:overflow-visible">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={cx("flex min-h-11 shrink-0 items-center gap-3 rounded-xl px-3.5 text-left text-sm font-semibold transition", tab === t.id ? "bg-amber/12 text-amber" : "text-mute hover:bg-surface hover:text-ink")}>
              <t.Icon size={18} />{t.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          <div className="mb-4"><h2 className="font-display text-xl font-extrabold">{cur.label}</h2><p className="text-sm text-mute">{cur.hint}</p></div>
          {tab === "business" && <Business />}
          {tab === "rates" && <Rates />}
          {tab === "menu" && <MenuSettings />}
          {tab === "staff" && <StaffSettings />}
          {tab === "agent" && <AgentPanel />}
          {tab === "log" && <Card className="max-w-3xl"><ActivityFeed limit={300} /></Card>}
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
  return <input key={value} className={cx(inputCls, "num", className)} inputMode="decimal" defaultValue={value} onBlur={(e) => { const n = parseFloat(e.target.value); onSave(Number.isFinite(n) ? n : 0); }} />;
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
            <Field label="Phone"><input className={inputCls} value={s.phone} onChange={(e) => actions.patchSettings({ phone: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Address or tagline"><input className={inputCls} value={s.address} onChange={(e) => actions.patchSettings({ address: e.target.value })} /></Field></div>
            <div className="sm:col-span-2"><Field label="Receipt footer"><input className={inputCls} value={s.receiptFooter} onChange={(e) => actions.patchSettings({ receiptFooter: e.target.value })} /></Field></div>
          </div>
        </Card>
        <Card title="Discounts and alerts">
          <Field label="Senior Citizen and PWD discount (%)"><Num className="max-w-32" value={s.scDiscountPct} onSave={(n) => actions.patchSettings({ scDiscountPct: n })} /></Field>
          <div className="mt-3 border-t border-line pt-2"><Toggle on={s.soundOn} onChange={(v) => actions.patchSettings({ soundOn: v })} label="Sound alerts" hint="Beep when a prepaid table has 10 and 5 minutes left." /></div>
        </Card>
        <SyncPanel />
        <Card title="Danger zone" hint="Clear test sales before opening for real, or reset everything back to the sample data.">
          <div className="flex flex-wrap gap-2"><ClearSalesButton /><ResetButton /></div>
        </Card>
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
      <Field label="Sync key (same as BB_SYNC_KEY on the server, blank if none)">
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
        <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
          {d.tables.map((t) => (
            <div key={t.id} className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-2.5">
              <span className="num grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface2 font-display text-lg font-black">{t.number}</span>
              <input key={t.name} className={cx(inputCls, "min-h-11 min-w-0 flex-1 py-1")} defaultValue={t.name} aria-label="Table name" onBlur={(e) => e.target.value.trim() && actions.patchTable(t.id, { name: e.target.value.trim() })} />
              <select aria-label="Rate plan" className={cx(inputCls, "min-h-11 w-32 py-1")} value={t.ratePlanId} onChange={(e) => actions.setTablePlan(t.id, e.target.value)}>
                {d.ratePlans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          ))}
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

function MenuSettings() {
  const d = useDB();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [edit, setEdit] = useState<MenuItem | null>(null);
  const cats = useMemo(() => ["All", ...Array.from(new Set(d.menu.map((m) => m.category)))], [d.menu]);
  const shown = d.menu.filter((m) => (cat === "All" || m.category === cat) && (!q || m.name.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className={cx(inputCls, "min-h-11 w-56 pl-9")} placeholder="Search menu" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="flex flex-1 flex-wrap gap-1.5">{cats.map((c) => <button key={c} onClick={() => setCat(c)} className={cx("min-h-10 rounded-full px-3.5 text-sm font-semibold transition", cat === c ? "bg-amber text-night" : "bg-surface text-mute hover:text-ink")}>{c}</button>)}</div>
        <Btn v="primary" onClick={() => setEdit({ id: "m" + Date.now(), name: "", category: cat === "All" ? "Beer" : cat, price: 0, station: "bar", active: true })}><Plus size={16} className="mr-1.5 inline -mt-0.5" />Add item</Btn>
      </div>
      <div className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">
        {shown.map((m) => (
          <button key={m.id} onClick={() => setEdit(m)} className={cx("flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left transition hover:border-amber", !m.active && "opacity-50")}>
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{m.name}</div>
              <div className="mt-1 flex flex-wrap gap-1.5"><Chip>{m.category}</Chip>{m.station !== "none" && <Chip tone="slate">{m.station === "bar" ? "Bar" : "Kitchen"}</Chip>}{m.stock !== undefined && <Chip tone={m.stock === 0 ? "danger" : m.stock <= 10 ? "amber" : "ok"}>{m.stock === 0 ? "Out" : `${m.stock} left`}</Chip>}{!m.active && <Chip tone="danger">Hidden</Chip>}</div>
            </div>
            <span className="num font-display text-lg font-black text-amber">{peso(m.price).replace(".00", "")}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="py-10 text-center text-sm text-mute">No items match.</p>}
      {edit && <Modal title={edit.name ? "Edit item" : "New item"} onClose={() => setEdit(null)}><MenuForm m={edit} cats={cats.filter((c) => c !== "All")} onDone={() => setEdit(null)} exists={d.menu.some((x) => x.id === edit.id)} /></Modal>}
    </div>
  );
}

function MenuForm({ m, cats, onDone, exists }: { m: MenuItem; cats: string[]; onDone: () => void; exists: boolean }) {
  const [v, setV] = useState({ ...m, stockTxt: m.stock === undefined ? "" : String(m.stock), priceTxt: String(m.price) });
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <FoodArt item={v} className="h-24 w-24 shrink-0 rounded-2xl" />
        <div className="space-y-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-surface2 px-4 text-sm font-semibold hover:bg-line">
            {v.photo ? "Change photo" : "Add a photo"}
            <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { const photo = await toSmallPhoto(f); setV((x) => ({ ...x, photo })); } catch {} } }} />
          </label>
          {v.photo && <button type="button" className="block text-xs font-semibold text-danger" onClick={() => setV({ ...v, photo: undefined })}>Remove photo</button>}
          <p className="text-xs text-mute">Shown on the table tablets. Without one, a drawing is used.</p>
        </div>
      </div>
      <Field label="Name"><input autoFocus className={inputCls} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Category"><input list="cats" className={inputCls} value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></Field>
        <Field label="Price (peso)"><input className={inputCls} inputMode="decimal" value={v.priceTxt} onChange={(e) => setV({ ...v, priceTxt: e.target.value })} /></Field>
        <Field label="Prepared at"><select className={inputCls} value={v.station} onChange={(e) => setV({ ...v, station: e.target.value as MenuItem["station"] })}><option value="bar">Bar</option><option value="kitchen">Kitchen</option><option value="none">Nowhere (rental)</option></select></Field>
        <Field label="Stock (blank = not counted)"><input className={inputCls} inputMode="numeric" value={v.stockTxt} onChange={(e) => setV({ ...v, stockTxt: e.target.value })} /></Field>
      </div>
      <Toggle on={v.active} onChange={(a) => setV({ ...v, active: a })} label="Available on the menu" hint="Turn off to hide it without deleting." />
      <div className="flex gap-2">
        {exists && <Btn v="danger" onClick={() => { actions.deleteMenu(m.id); onDone(); }}>Delete</Btn>}
        <Btn v="primary" className="flex-1" disabled={!v.name.trim()} onClick={() => {
          actions.upsertMenu({ id: v.id, name: v.name.trim(), category: v.category.trim() || "Other", price: parseFloat(v.priceTxt) || 0, station: v.station, active: v.active, photo: v.photo, stock: v.stockTxt === "" ? undefined : parseInt(v.stockTxt) || 0 });
          onDone();
        }}>Save</Btn>
      </div>
    </div>
  );
}

const ROLE_TONE: Record<Role, "amber" | "violet" | "slate" | "mute"> = { owner: "amber", manager: "violet", cashier: "slate", waiter: "mute", setter: "amber", kitchen: "violet" };
const ROLE_HINT: Record<Role, string> = { owner: "Everything", manager: "Sales, settings, voids", cashier: "Tables, history, payments", waiter: "Tables only", setter: "Rack and call requests", kitchen: "Food and drink orders" };

function StaffSettings() {
  const d = useDB();
  const [edit, setEdit] = useState<Staff | null>(null);
  return (
    <div>
      <Btn v="primary" className="mb-4" onClick={() => setEdit({ id: "s" + Date.now(), name: "", role: "waiter", pin: "" })}><Plus size={16} className="mr-1.5 inline -mt-0.5" />Add staff</Btn>
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {d.staff.map((x) => (
          <button key={x.id} onClick={() => setEdit(x)} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left transition hover:border-amber">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-amber font-display text-lg font-black text-night">{x.name.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0 flex-1"><div className="truncate font-semibold">{x.name}</div><div className="text-xs text-mute">{ROLE_HINT[x.role]}</div></div>
            <Chip tone={ROLE_TONE[x.role]}>{x.role[0].toUpperCase() + x.role.slice(1)}</Chip>
          </button>
        ))}
      </div>
      <p className="mt-4 max-w-xl text-sm text-mute">Owner and manager PINs approve voids and discounts. Change the starting PINs before the shop goes live.</p>
      {edit && <Modal title={d.staff.some((s) => s.id === edit.id) ? "Edit staff" : "New staff"} onClose={() => setEdit(null)}><StaffForm x={edit} onDone={() => setEdit(null)} exists={d.staff.some((s) => s.id === edit.id)} /></Modal>}
    </div>
  );
}

function StaffForm({ x, onDone, exists }: { x: Staff; onDone: () => void; exists: boolean }) {
  const [v, setV] = useState(x);
  return (
    <div className="space-y-3">
      <Field label="Name"><input autoFocus className={inputCls} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-mute">Role</div>
        <div className="grid grid-cols-2 gap-2">{(["owner", "manager", "cashier", "waiter", "setter", "kitchen"] as Role[]).map((r) => (
          <button key={r} type="button" onClick={() => setV({ ...v, role: r })} className={cx("rounded-xl border p-2.5 text-left transition", v.role === r ? "border-amber bg-amber/10" : "border-line")}><div className="text-sm font-semibold capitalize">{r}</div><div className="text-[11px] text-mute">{ROLE_HINT[r]}</div></button>
        ))}</div>
      </div>
      <Field label="4-digit PIN"><input className={cx(inputCls, "num tracking-[.4em]")} inputMode="numeric" maxLength={4} value={v.pin} onChange={(e) => setV({ ...v, pin: e.target.value.replace(/\D/g, "") })} /></Field>
      <div className="flex gap-2">
        {exists && <Btn v="danger" onClick={() => { actions.deleteStaff(x.id); onDone(); }}>Delete</Btn>}
        <Btn v="primary" className="flex-1" disabled={!v.name.trim() || v.pin.length !== 4} onClick={() => { actions.upsertStaff(v); onDone(); }}>Save</Btn>
      </div>
    </div>
  );
}
