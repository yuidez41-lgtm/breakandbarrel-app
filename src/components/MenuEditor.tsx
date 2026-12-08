"use client";
import { only } from "@/lib/input";
import { useMemo, useState } from "react";
import { Camera, Pencil, Plus, Search } from "lucide-react";
import { actions, useDB } from "@/lib/store";
import { unitCost } from "@/lib/inventory";
import { peso } from "@/lib/billing";
import { toSmallPhoto } from "@/lib/photo";
import type { MenuItem } from "@/lib/types";
import { Btn, Chip, cx, Field, inputCls, Modal } from "./ui";
import { FoodArt } from "./FoodArt";
import { FieldError } from "./pickers";

const STATIONS: { id: MenuItem["station"]; label: string }[] = [
  { id: "kitchen", label: "Kitchen" },
  { id: "bar", label: "Bar" },
  { id: "none", label: "No preparing (rental)" },
];

async function pickPhoto(file: File | undefined, done: (photo: string) => void) {
  if (!file) return;
  try { done(await toSmallPhoto(file)); } catch { alert("That picture could not be opened. Use a JPG or PNG."); }
}

/**
 * The whole menu in one place: photos, names, prices, categories, stock and what is sold out.
 * `guard` asks for a PIN before changing the menu itself (used on the kitchen tablet).
 */
export default function MenuEditor({ guard }: { guard?: (run: () => void) => void }) {
  const d = useDB();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [edit, setEdit] = useState<MenuItem | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");
  const cats = useMemo(() => Array.from(new Set(d.menu.map((m) => m.category))), [d.menu]);
  const active = cat !== "All" && cats.includes(cat) ? cat : "All";
  const shown = d.menu.filter((m) => (active === "All" || m.category === active) && (!q || m.name.toLowerCase().includes(q.toLowerCase())));
  const protect = (run: () => void) => (guard ? guard(run) : run());

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input aria-label="Search menu" className={cx(inputCls, "min-h-11 w-56 pl-9")} placeholder="Search menu" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Btn v="primary" className="ml-auto" onClick={() => protect(() => setEdit({ id: "m" + Date.now(), name: "", category: active === "All" ? cats[0] ?? "Food" : active, price: 0, station: "kitchen", active: true }))}><Plus size={16} className="mr-1.5 inline -mt-0.5" />Add item</Btn>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {["All", ...cats].map((c) => <button key={c} onClick={() => setCat(c)} className={cx("min-h-10 rounded-full px-3.5 text-sm font-semibold transition", active === c ? "bg-amber text-night" : "bg-surface text-mute hover:text-ink")}>{c}</button>)}
        {active !== "All" && <button onClick={() => protect(() => { setNewName(active); setRenaming(true); })} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-3.5 text-sm font-semibold text-mute hover:text-ink"><Pencil size={13} />Rename category</button>}
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
        {shown.map((m) => {
          const out = m.soldOut || m.stock === 0;
          return (
            <article key={m.id} className={cx("flex flex-col overflow-hidden rounded-3xl border border-line bg-surface", !m.active && "opacity-55")}>
              <div className="relative aspect-[4/3] bg-night">
                {m.photo ? <FoodArt item={m} className="h-full w-full" /> : (
                  <label className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 text-mute transition hover:text-amber">
                    <Camera size={30} strokeWidth={1.6} />
                    <span className="text-sm font-semibold">Add photo</span>
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; protect(() => void pickPhoto(f, (photo) => actions.upsertMenu({ ...m, photo }))); }} />
                  </label>
                )}
                <div className="absolute left-2 top-2 flex gap-1.5">
                  {out && <span className="rounded-full bg-danger px-2.5 py-1 text-xs font-black text-white">Sold out</span>}
                  {!m.active && <span className="rounded-full bg-night px-2.5 py-1 text-xs font-black">Hidden</span>}
                </div>
              </div>
              <div className="flex flex-1 flex-col gap-2 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold leading-snug">{m.name}</span>
                  <span className="num font-display text-lg font-black text-amber">{peso(m.price).replace(".00", "")}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Chip>{m.category}</Chip>
                  {m.station !== "none" && <Chip tone="slate">{m.station === "bar" ? "Bar" : "Kitchen"}</Chip>}
                  {m.stock !== undefined && <Chip tone={m.stock === 0 ? "danger" : m.stock <= 10 ? "amber" : "ok"}>{m.stock} left</Chip>}
                </div>
                <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
                  <button onClick={() => actions.upsertMenu({ ...m, soldOut: !m.soldOut })} aria-pressed={!!m.soldOut} className={cx("min-h-11 rounded-xl text-sm font-bold transition", m.soldOut ? "bg-ok/15 text-ok" : "bg-surface2 hover:bg-line")}>{m.soldOut ? "Back in" : "Sold out"}</button>
                  <button onClick={() => protect(() => setEdit(m))} className="min-h-11 rounded-xl bg-amber/15 text-sm font-bold text-amber transition hover:bg-amber hover:text-night">Edit</button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {shown.length === 0 && <p className="py-10 text-center text-sm text-mute">No items match.</p>}

      {edit && <Modal title={d.menu.some((x) => x.id === edit.id) ? "Edit item" : "New item"} onClose={() => setEdit(null)}><MenuForm m={edit} cats={cats} onDone={() => setEdit(null)} exists={d.menu.some((x) => x.id === edit.id)} /></Modal>}
      {renaming && (
        <Modal title={`Rename ${active}`} onClose={() => setRenaming(false)}>
          <form onSubmit={(e) => { e.preventDefault(); const to = newName.trim(); if (!to) return; actions.renameCategory(active, to); setCat(to); setRenaming(false); }} className="space-y-3">
            <input autoFocus aria-label="Category name" className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} />
            <p className="text-xs text-mute">Every item in this category moves with it. Typing the name of another category merges the two.</p>
            <Btn v="primary" type="submit" className="w-full">Save name</Btn>
          </form>
        </Modal>
      )}
    </div>
  );
}

function MenuForm({ m, cats, onDone, exists }: { m: MenuItem; cats: string[]; onDone: () => void; exists: boolean }) {
  const [v, setV] = useState({ ...m, stockTxt: m.stock === undefined ? "" : String(m.stock), priceTxt: exists ? String(m.price) : "" });
  const [error, setError] = useState("");
  const d = useDB();
  const [costTxt, setCostTxt] = useState(m.cost === undefined ? "" : String(m.cost));
  const [recipe, setRecipe] = useState((m.recipe ?? []).map((r) => ({ ingredientId: r.ingredientId, qty: String(r.qty) })));
  const lines = recipe.map((r) => ({ ingredientId: r.ingredientId, qty: parseFloat(r.qty) || 0 })).filter((r) => r.ingredientId && r.qty > 0);
  const recipeCost = lines.length ? unitCost({ ...m, recipe: lines }, d.ingredients) : undefined;
  const [sure, setSure] = useState(false);
  const save = () => {
    if (!v.name.trim()) return setError("Type the name of the item.");
    const price = parseFloat(v.priceTxt);
    if (!Number.isFinite(price) || price < 0) return setError("Type a price.");
    actions.upsertMenu({ id: v.id, name: v.name.trim(), category: v.category.trim() || "Other", price, station: v.station, active: v.active, soldOut: v.soldOut, photo: v.photo, stock: v.stockTxt === "" ? undefined : parseInt(v.stockTxt) || 0, cost: costTxt.trim() === "" ? undefined : parseFloat(costTxt) || 0, recipe: lines.length ? lines : undefined });
    onDone();
  };
  const pill = (on: boolean) => cx("min-h-10 rounded-xl border px-3 text-sm font-semibold transition", on ? "border-amber bg-amber/10 text-amber" : "border-line text-mute hover:text-ink");
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <FoodArt item={v} className="h-28 w-28 shrink-0 rounded-2xl" />
        <div className="space-y-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-surface2 px-4 text-sm font-semibold hover:bg-line">
            <Camera size={16} />{v.photo ? "Change photo" : "Add a photo"}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pickPhoto(e.target.files?.[0], (photo) => setV((x) => ({ ...x, photo })))} />
          </label>
          {v.photo && <button type="button" className="block text-xs font-semibold text-danger" onClick={() => setV({ ...v, photo: undefined })}>Remove photo</button>}
          <p className="text-xs text-mute">Guests see this when they scan the table QR.</p>
        </div>
      </div>
      <Field label="Name"><input autoFocus className={inputCls} value={v.name} onChange={(e) => { setV({ ...v, name: e.target.value }); setError(""); }} /></Field>
      <Field label="Price (peso)"><input className={cx(inputCls, "num text-xl font-bold")} inputMode="decimal" onInput={only.money} value={v.priceTxt} onChange={(e) => { setV({ ...v, priceTxt: e.target.value }); setError(""); }} /></Field>
      <div>
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-mute">Category</span>
        <div className="mb-2 flex flex-wrap gap-1.5">{cats.map((c) => <button key={c} type="button" onClick={() => setV({ ...v, category: c })} className={pill(v.category === c)}>{c}</button>)}</div>
        <input aria-label="Category name" className={inputCls} placeholder="Or type a new category" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} />
      </div>
      <div>
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-mute">Prepared at</span>
        <div className="flex flex-wrap gap-1.5">{STATIONS.map((s) => <button key={s.id} type="button" onClick={() => setV({ ...v, station: s.id })} className={pill(v.station === s.id)}>{s.label}</button>)}</div>
      </div>
      <div>
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-mute">Recipe: what one serving uses</span>
        {recipe.map((r, n) => (
          <div key={n} className="mb-2 flex items-center gap-2">
            <select aria-label="Stock item" className={cx(inputCls, "min-w-0 flex-1")} value={r.ingredientId} onChange={(e) => setRecipe(recipe.map((x, i) => (i === n ? { ...x, ingredientId: e.target.value } : x)))}>
              <option value="">Choose a stock item</option>
              {d.ingredients.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit})</option>)}
            </select>
            <div className="w-24 shrink-0"><input aria-label="Quantity" className={inputCls} inputMode="decimal" onInput={only.money} placeholder="Qty" value={r.qty} onChange={(e) => setRecipe(recipe.map((x, i) => (i === n ? { ...x, qty: e.target.value } : x)))} /></div>
            <button type="button" aria-label="Remove line" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface2" onClick={() => setRecipe(recipe.filter((_, i) => i !== n))}>×</button>
          </div>
        ))}
        {d.ingredients.length === 0
          ? <p className="text-xs text-mute">Add stock items on the Stock screen first.</p>
          : <Btn size="sm" onClick={() => setRecipe([...recipe, { ingredientId: "", qty: "" }])}>Add ingredient</Btn>}
      </div>
      {recipeCost !== undefined
        ? <p className="rounded-xl bg-night p-3 text-sm">Costs <b>{peso(recipeCost)}</b> to make, from the recipe.</p>
        : <Field label="Cost to you (peso, for profit reports)"><input className={inputCls} inputMode="decimal" onInput={only.money} value={costTxt} onChange={(e) => setCostTxt(e.target.value)} /></Field>}
      <Field label="Stock left (leave blank if you do not count it)"><input className={inputCls} inputMode="numeric" onInput={only.whole} value={v.stockTxt} onChange={(e) => setV({ ...v, stockTxt: e.target.value.replace(/\D/g, "") })} /></Field>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setV({ ...v, active: !v.active })} className={pill(v.active)}>{v.active ? "Shown on the menu" : "Hidden from the menu"}</button>
        <button type="button" onClick={() => setV({ ...v, soldOut: !v.soldOut })} className={pill(!!v.soldOut)}>{v.soldOut ? "Marked sold out" : "Available today"}</button>
      </div>
      <FieldError>{error}</FieldError>
      <div className="flex gap-2">
        {exists && <Btn v="danger" onClick={() => (sure ? (actions.deleteMenu(m.id), onDone()) : setSure(true))}>{sure ? "Tap again to delete" : "Delete"}</Btn>}
        <Btn v="primary" className="flex-1" onClick={save}>Save</Btn>
      </div>
    </div>
  );
}
