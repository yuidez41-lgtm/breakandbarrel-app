import type { DB } from "./types";

/** Brings saved data up to the shop's current rules. Safe to run any number of times. */
export function migrate(d: DB): DB {
  d.ingredients ??= [];
  d.stockMoves ??= [];
  d.requests ??= [];
  // tables open for at least 1 hour, then 30-minute steps (older data had a 30-minute minimum)
  for (const p of d.ratePlans) {
    const seeded = p.id === "rp-std";
    if (seeded && p.minimumMins === 30 && p.roundingMins === 15) { p.minimumMins = 60; p.roundingMins = 30; }
  }
  // after the first hour the shop charges by the minute (₱150/hr = ₱2.50 a minute), with no free minutes
  let moved = false;
  for (const p of d.ratePlans) {
    if (p.v === 2) continue;
    p.roundingMins = 1; p.graceMins = 0; p.v = 2;
    moved = true;
  }
  if (moved) {
    for (const s of d.sessions) if (s.status !== "billed") { s.plan.roundingMins = 1; s.plan.graceMins = 0; }
    // the setter (racks the balls) was added at the same time
    if (!d.staff.some((x) => x.role === "setter" || x.pin === "4444")) d.staff.push({ id: "s-setter", name: "Setter", role: "setter", pin: "4444" });
    if (!d.staff.some((x) => x.role === "kitchen" || x.pin === "5555")) d.staff.push({ id: "s-kitchen", name: "Kitchen", role: "kitchen", pin: "5555" });
  }
  for (const t of d.tables) delete (t as { call?: unknown }).call; // calls are now kept per button
  // the shop has no VIP tables and no happy hour: move any such table to Standard and drop those rates
  for (const t of d.tables) {
    if (t.group === "VIP") t.group = "Standard";
    if (t.ratePlanId === "rp-vip" || t.ratePlanId === "rp-hh") t.ratePlanId = "rp-std";
  }
  d.ratePlans = d.ratePlans.filter((p) => p.id !== "rp-vip" && p.id !== "rp-hh");
  return d;
}
