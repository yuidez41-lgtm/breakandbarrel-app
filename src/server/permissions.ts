/**
 * What a signed-in device may change, checked on the server so it cannot be skipped from the browser.
 * "key" is the owner's sync key. Everyday work (tables, orders, bills, stock) is open to all staff.
 */
import type { Role, Staff } from "@/lib/types";
import type { Op } from "@/lib/sync";

export async function allowedOps(role: Role | "key", ops: Op[], staffById: (id: string) => Promise<Staff | undefined>): Promise<Op[]> {
  if (role === "key") return ops;
  const owner = role === "owner";
  const boss = owner || role === "manager";
  const out: Op[] = [];
  for (const op of ops) {
    if (op.c === "reset") { if (owner) out.push(op); continue; }
    if (op.c === "audit" && op.v === null) continue; // nobody tidies away the log
    if (op.c === "ratePlans" && !boss) continue;
    if (op.c === "settings" && !boss) {
      // taking a payment moves the bill number on; nothing else in the settings
      if (op.v.nextBillNo !== undefined) out.push({ c: "settings", v: { nextBillNo: op.v.nextBillNo } });
      continue;
    }
    if (op.c === "staff") {
      if (!boss) continue;
      // a manager looks after staff, but cannot make, change or remove an owner
      if (!owner && ((op.v as unknown as Staff | null)?.role === "owner" || (await staffById(op.id))?.role === "owner")) continue;
    }
    out.push(op);
  }
  return out;
}
