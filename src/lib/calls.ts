import type { CallKind, Role, TableCall, TableDef } from "./types";

export const CALL_LABEL: Record<CallKind, string> = { setter: "Rack the balls", waiter: "Call a waiter", bill: "Bill please" };

/** Whose phone rings for each button. The counter and managers hear everything. */
export const CALL_ROLES: Record<CallKind, Role[]> = {
  setter: ["setter", "cashier", "manager", "owner"],
  waiter: ["waiter", "cashier", "manager", "owner"],
  bill: ["waiter", "cashier", "manager", "owner"],
};

/** A guest can use the same button again only this long after the last call. */
export const CALL_COOLDOWN_MS = 60_000;

export interface OpenCall extends TableCall { kind: CallKind; table: TableDef }

/** Calls nobody has finished yet, oldest first. */
export function openCalls(tables: TableDef[]): OpenCall[] {
  return tables
    .flatMap((table) => Object.entries(table.calls ?? {}).flatMap(([kind, c]) => (c && !c.doneAt ? [{ ...c, kind: kind as CallKind, table }] : [])))
    .sort((a, b) => a.at - b.at);
}

/** Milliseconds before this button can be pressed again (0 = now). */
export function callWait(c: TableCall | undefined, now: number) {
  if (!c) return 0;
  return Math.max(0, CALL_COOLDOWN_MS - (now - Math.max(c.at, c.doneAt ?? 0)));
}
