import type { DB } from "./types";

/** Brings saved data up to the shop's current rules. Safe to run any number of times. */
export function migrate(d: DB): DB {
  // tables open for at least 1 hour, then 30-minute steps (older data had a 30-minute minimum)
  for (const p of d.ratePlans) {
    const seeded = p.id === "rp-std";
    if (seeded && p.minimumMins === 30 && p.roundingMins === 15) { p.minimumMins = 60; p.roundingMins = 30; }
  }
  // the shop has no VIP tables and no happy hour: move any such table to Standard and drop those rates
  for (const t of d.tables) {
    if (t.group === "VIP") t.group = "Standard";
    if (t.ratePlanId === "rp-vip" || t.ratePlanId === "rp-hh") t.ratePlanId = "rp-std";
  }
  d.ratePlans = d.ratePlans.filter((p) => p.id !== "rp-vip" && p.id !== "rp-hh");
  return d;
}
