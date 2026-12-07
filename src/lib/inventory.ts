/**
 * Recipe-based stock. Nothing stores "how much is left": it is worked out from the stock records
 * (deliveries, wastage, counts) minus what the orders used. Two devices selling at the same moment
 * therefore can never overwrite each other's deduction.
 */
import type { DB, Ingredient, MenuItem, StockMove, StockMoveType } from "./types";

export const MOVE_LABEL: Record<StockMoveType, string> = {
  opening: "Starting stock",
  delivery: "Delivery",
  waste: "Wastage",
  spill: "Spillage",
  expired: "Expired",
  staff: "Staff consumption",
  count: "Stock count",
};
/** Stock that left for a known reason other than a sale. */
export const LOSS_TYPES: StockMoveType[] = ["waste", "spill", "expired", "staff"];

export const round = (n: number, places = 3) => Math.round(n * 10 ** places) / 10 ** places;
export const fmtQty = (n: number, unit: string) => `${round(n).toLocaleString("en-PH")} ${unit}`;

/** What one serving costs: from the recipe if there is one, otherwise the typed cost. */
export function unitCost(m: MenuItem, ingredients: Ingredient[]): number | undefined {
  if (!m.recipe?.length) return m.cost;
  return round(m.recipe.reduce((a, r) => a + r.qty * (ingredients.find((i) => i.id === r.ingredientId)?.cost ?? 0), 0), 2);
}

/** How much of each ingredient the orders have used. A removed item that was never sent used nothing. */
export function usage(d: DB, from = 0): Map<string, number> {
  const used = new Map<string, number>();
  for (const o of d.orders) {
    for (const i of o.items) {
      if (!i.used || i.at < from || (i.voided && i.status === "new")) continue;
      for (const [id, qty] of i.used) used.set(id, (used.get(id) ?? 0) + qty * i.qty);
    }
  }
  return used;
}

export function stockLevels(d: DB): Map<string, number> {
  const level = new Map<string, number>(d.ingredients.map((i) => [i.id, 0]));
  for (const m of d.stockMoves) level.set(m.ingredientId, (level.get(m.ingredientId) ?? 0) + m.qty);
  for (const [id, qty] of usage(d)) level.set(id, (level.get(id) ?? 0) - qty);
  for (const [id, qty] of level) level.set(id, round(qty));
  return level;
}

export interface VarianceRow {
  ingredient: Ingredient;
  delivered: number;
  used: number;
  losses: number; // recorded wastage, spillage, expired, staff
  lossValue: number;
  unexplained: number; // counts: negative = missing
  unexplainedValue: number;
  onHand: number;
}

/** Per ingredient for a period: what came in, what was used or written off, and what a count could not explain. */
export function varianceReport(d: DB, from: number): VarianceRow[] {
  const used = usage(d, from);
  const level = stockLevels(d);
  const value = (m: StockMove) => m.qty * m.cost;
  return d.ingredients.map((ingredient) => {
    const moves = d.stockMoves.filter((m) => m.ingredientId === ingredient.id && m.at >= from);
    const losses = moves.filter((m) => LOSS_TYPES.includes(m.type));
    const counts = moves.filter((m) => m.type === "count");
    return {
      ingredient,
      delivered: round(moves.filter((m) => m.type === "delivery").reduce((a, m) => a + m.qty, 0)),
      used: round(used.get(ingredient.id) ?? 0),
      losses: round(-losses.reduce((a, m) => a + m.qty, 0)),
      lossValue: round(-losses.reduce((a, m) => a + value(m), 0), 2),
      unexplained: round(counts.reduce((a, m) => a + m.qty, 0)),
      unexplainedValue: round(counts.reduce((a, m) => a + value(m), 0), 2),
      onHand: level.get(ingredient.id) ?? 0,
    };
  });
}
