"use client";
import { only } from "@/lib/input";
import { useState } from "react";
import { ClipboardCheck, Download, Package, PackagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { actions, isManager, useDB } from "@/lib/store";
import { peso } from "@/lib/billing";
import { LOSS_TYPES, MOVE_LABEL, fmtQty, stockLevels, varianceReport } from "@/lib/inventory";
import { useUser } from "@/lib/useUser";
import type { Ingredient, StockMoveType } from "@/lib/types";
import { Btn, Card, Chip, cx, downloadCsv, Empty, Field, inputCls, Modal, PageHeader, Segmented, Stat } from "./ui";

type Tab = "stock" | "variance" | "log";
type Action = { g: Ingredient; type: "delivery" | "loss" | "count" };
const DAY = 86400000;
const signedPeso = (n: number) => (n < 0 ? "-" : n > 0 ? "+" : "") + peso(Math.abs(n));

/** Ingredients and bottles: what is left, what came in, what was thrown away, and what is missing. */
export default function Stock() {
  const d = useDB();
  const user = useUser();
  const boss = isManager(user);
  const [tab, setTab] = useState<Tab>("stock");
  const [days, setDays] = useState<"1" | "7" | "30" | "0">("7");
  const [edit, setEdit] = useState<Ingredient | null>(null);
  const [act, setAct] = useState<Action | null>(null);

  const from = days === "0" ? 0 : new Date(new Date().setHours(0, 0, 0, 0)).getTime() - (Number(days) - 1) * DAY;
  const level = stockLevels(d);
  const rows = varianceReport(d, from);
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  const items = [...d.ingredients].sort((a, b) => a.name.localeCompare(b.name));
  const low = items.filter((g) => (level.get(g.id) ?? 0) <= (g.low ?? 0));
  const log = d.stockMoves.filter((m) => m.at >= from).sort((a, b) => b.at - a.at);
  const nameOf = (id: string) => d.ingredients.find((g) => g.id === id);

  const exportVariance = () =>
    downloadCsv(`stock-variance-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Item", "Unit", "Delivered", "Used in sales", "Recorded losses", "Loss value", "Unexplained", "Unexplained value", "On hand now"],
      ...rows.map((r) => [r.ingredient.name, r.ingredient.unit, r.delivered, r.used, r.losses, r.lossValue, r.unexplained, r.unexplainedValue, r.onHand]),
    ]);

  return (
    <div>
      <PageHeader title="Stock" sub="Sales take stock out by recipe. Count the shelf to see what is missing.">
        <Segmented value={tab} onChange={setTab} options={boss ? [{ id: "stock", label: "On hand" }, { id: "variance", label: "Variance" }, { id: "log", label: "Records" }] : [{ id: "stock", label: "On hand" }, { id: "log", label: "Records" }]} />
        {tab !== "stock" && <Segmented value={days} onChange={setDays} options={[{ id: "1", label: "Today" }, { id: "7", label: "7 days" }, { id: "30", label: "30 days" }, { id: "0", label: "All" }]} />}
        {tab === "variance" && <Btn size="sm" onClick={exportVariance} disabled={!rows.length}><Download size={15} className="mr-1.5 inline -mt-0.5" />Export CSV</Btn>}
        {tab === "stock" && boss && <Btn v="primary" onClick={() => setEdit({ id: "g" + Date.now(), name: "", unit: "pc", cost: 0 })}><Plus size={16} className="mr-1.5 inline -mt-0.5" />Add stock item</Btn>}
      </PageHeader>

      {tab === "stock" && (items.length === 0 ? (
        <Empty Icon={Package} title="No stock items yet" hint="Add the things you buy (chicken, oil, a bottle of beer), then set each menu item's recipe in Settings, Menu." />
      ) : (
        <>
          {low.length > 0 && <p className="mb-3 rounded-2xl border border-ember/40 bg-ember/10 p-3 text-sm">Running low: {low.map((g) => g.name).join(", ")}</p>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-3">
            {items.map((g) => {
              const left = level.get(g.id) ?? 0;
              return (
                <article key={g.id} className="rounded-3xl border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold">{g.name}</span>
                    {boss && <button aria-label={`Edit ${g.name}`} onClick={() => setEdit(g)} className="grid h-8 w-8 place-items-center rounded-lg bg-surface2 text-mute hover:text-ink"><Pencil size={14} /></button>}
                  </div>
                  <div className={cx("num mt-1 font-display text-2xl font-black", left <= 0 ? "text-danger" : left <= (g.low ?? 0) ? "text-ember" : "text-amber")}>{fmtQty(left, g.unit)}</div>
                  <div className="text-xs text-mute">{peso(g.cost)} per {g.unit} · worth {peso(Math.max(0, left) * g.cost)}</div>
                  <div className={cx("mt-3 grid gap-1.5", boss ? "grid-cols-3" : "grid-cols-1")}>
                    {boss && <Btn size="sm" onClick={() => setAct({ g, type: "delivery" })}><PackagePlus size={14} className="mr-1 inline -mt-0.5" />In</Btn>}
                    <Btn size="sm" onClick={() => setAct({ g, type: "loss" })}><Trash2 size={14} className="mr-1 inline -mt-0.5" />Loss</Btn>
                    {boss && <Btn size="sm" onClick={() => setAct({ g, type: "count" })}><ClipboardCheck size={14} className="mr-1 inline -mt-0.5" />Count</Btn>}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ))}

      {tab === "variance" && boss && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-3">
            <Stat label="Missing, no reason" value={peso(-sum((r) => Math.min(0, r.unexplainedValue)))} accent hint="Shortages found by counting" />
            <Stat label="Found over" value={peso(sum((r) => Math.max(0, r.unexplainedValue)))} hint="Counted more than expected" />
            <Stat label="Recorded losses" value={peso(sum((r) => r.lossValue))} hint="Wastage, spillage, expired, staff" />
          </div>
          <Card title="Variance by item" hint="Unexplained = what a stock count found compared with what should be there.">
            {rows.length === 0 ? <p className="text-sm text-mute">No stock items yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead><tr className="text-left text-xs uppercase text-mute">{["Item", "Delivered", "Used in sales", "Losses", "Unexplained", "Peso value", "On hand"].map((h, i) => <th key={h} className={cx("py-2 font-bold", i > 0 && "text-right")}>{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-line/70">
                    {[...rows].sort((a, b) => a.unexplainedValue - b.unexplainedValue).map((r) => (
                      <tr key={r.ingredient.id}>
                        <td className="py-2.5 font-semibold">{r.ingredient.name} <span className="text-xs text-mute">{r.ingredient.unit}</span></td>
                        <td className="num text-right">{r.delivered}</td>
                        <td className="num text-right">{r.used}</td>
                        <td className="num text-right">{r.losses}</td>
                        <td className={cx("num text-right font-bold", r.unexplained < 0 && "text-danger", r.unexplained > 0 && "text-ok")}>{r.unexplained}</td>
                        <td className={cx("num text-right font-bold", r.unexplainedValue < 0 && "text-danger", r.unexplainedValue > 0 && "text-ok")}>{signedPeso(r.unexplainedValue)}</td>
                        <td className="num text-right">{r.onHand}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {tab === "log" && (
        <Card title="Stock records" hint="Deliveries, losses and counts, with who entered them.">
          {log.length === 0 ? <p className="text-sm text-mute">Nothing recorded in this period.</p> : (
            <ul className="divide-y divide-line/70 text-sm">
              {log.slice(0, 300).map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <Chip tone={LOSS_TYPES.includes(m.type) ? "amber" : m.type === "count" && m.qty < 0 ? "danger" : "mute"}>{MOVE_LABEL[m.type]}</Chip>
                  <span className="font-semibold">{nameOf(m.ingredientId)?.name ?? "Deleted item"}</span>
                  <span className="min-w-0 flex-1 text-xs text-mute">{new Date(m.at).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {m.by}{m.note ? ` · ${m.note}` : ""}</span>
                  <span className="num font-bold">{m.qty > 0 ? "+" : ""}{fmtQty(m.qty, nameOf(m.ingredientId)?.unit ?? "")}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {edit && <Modal title={d.ingredients.some((g) => g.id === edit.id) ? "Edit stock item" : "New stock item"} onClose={() => setEdit(null)}><ItemForm g={edit} exists={d.ingredients.some((g) => g.id === edit.id)} inRecipe={d.menu.filter((m) => m.recipe?.some((r) => r.ingredientId === edit.id)).map((m) => m.name)} onDone={() => setEdit(null)} /></Modal>}
      {act && <Modal title={`${act.type === "delivery" ? "Delivery" : act.type === "count" ? "Count" : "Record a loss"}: ${act.g.name}`} onClose={() => setAct(null)}><MoveForm a={act} expected={level.get(act.g.id) ?? 0} onDone={() => setAct(null)} /></Modal>}
    </div>
  );
}

function ItemForm({ g, exists, inRecipe, onDone }: { g: Ingredient; exists: boolean; inRecipe: string[]; onDone: () => void }) {
  const [v, setV] = useState({ name: g.name, unit: g.unit, cost: exists ? String(g.cost) : "", low: g.low === undefined ? "" : String(g.low), start: "" });
  const save = () => {
    if (!v.name.trim()) return;
    actions.upsertIngredient({ id: g.id, name: v.name.trim(), unit: v.unit.trim() || "pc", cost: parseFloat(v.cost) || 0, low: v.low === "" ? undefined : parseFloat(v.low) || 0 }, parseFloat(v.start) || 0);
    onDone();
  };
  return (
    <div className="space-y-3">
      <Field label="Name"><input autoFocus className={inputCls} placeholder="e.g. Chicken piece" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
      <Field label="Counted in"><input className={inputCls} placeholder="pc, g, ml, bottle" value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} /></Field>
      <Field label={`Cost per ${v.unit || "unit"} (peso)`}><input className={inputCls} inputMode="decimal" onInput={only.money} value={v.cost} onChange={(e) => setV({ ...v, cost: e.target.value })} /></Field>
      <Field label="Warn when this much is left"><input className={inputCls} inputMode="decimal" onInput={only.money} value={v.low} onChange={(e) => setV({ ...v, low: e.target.value })} /></Field>
      {!exists && <Field label="How much is there now"><input className={inputCls} inputMode="decimal" onInput={only.money} value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} /></Field>}
      {exists && inRecipe.length > 0 && <p className="text-xs text-mute">Used by: {inRecipe.join(", ")}. Take it out of those recipes before deleting.</p>}
      <div className="flex gap-2">
        {exists && <Btn v="danger" disabled={inRecipe.length > 0} onClick={() => { actions.deleteIngredient(g.id); onDone(); }}>Delete</Btn>}
        <Btn v="primary" className="flex-1" disabled={!v.name.trim()} onClick={save}>Save</Btn>
      </div>
    </div>
  );
}

function MoveForm({ a, expected, onDone }: { a: Action; expected: number; onDone: () => void }) {
  const [qty, setQty] = useState("");
  const [kind, setKind] = useState<StockMoveType>("waste");
  const [note, setNote] = useState("");
  const [cost, setCost] = useState(String(a.g.cost));
  const n = parseFloat(qty);
  const type: StockMoveType = a.type === "loss" ? kind : a.type;
  const ok = Number.isFinite(n) && (a.type === "count" ? n >= 0 : n > 0);
  return (
    <div className="space-y-3">
      {a.type === "loss" && (
        <div className="grid grid-cols-2 gap-2">
          {LOSS_TYPES.map((t) => <Btn key={t} size="sm" v={kind === t ? "primary" : "soft"} onClick={() => setKind(t)}>{MOVE_LABEL[t]}</Btn>)}
        </div>
      )}
      <Field label={a.type === "count" ? `How much is really there (${a.g.unit})` : `How much (${a.g.unit})`}><input autoFocus className={cx(inputCls, "num text-2xl font-bold")} inputMode="decimal" onInput={only.money} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
      {a.type === "delivery" && <Field label={`Cost per ${a.g.unit} (peso)`}><input className={inputCls} inputMode="decimal" onInput={only.money} value={cost} onChange={(e) => setCost(e.target.value)} /></Field>}
      {a.type === "count" && ok && (
        <p className="rounded-xl bg-night p-3 text-sm">Should be <b>{fmtQty(expected, a.g.unit)}</b>. {n === expected ? "It matches." : <b className={n < expected ? "text-danger" : "text-ok"}>{n < expected ? "Missing " : "Over by "}{fmtQty(Math.abs(n - expected), a.g.unit)} ({peso(Math.abs(n - expected) * a.g.cost)})</b>}</p>
      )}
      <Field label="Note (optional)"><input className={inputCls} value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} /></Field>
      <Btn v="primary" size="lg" className="w-full" disabled={!ok} onClick={() => { actions.stockMove(a.g.id, type, n, note, a.type === "delivery" ? parseFloat(cost) : undefined); onDone(); }}>Save</Btn>
    </div>
  );
}
