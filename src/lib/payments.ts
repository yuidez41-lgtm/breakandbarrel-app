import type { Bill, PayAccount, PaymentOptions, PayMethod, Settings, Shift } from "./types";

export interface MethodInfo {
  id: PayMethod;
  label: string;
  color: string;
  statement?: string; // where to look up the real total when closing a shift
  qr?: boolean; // the shop can show its own QR for it
  hint: string;
}

export const METHODS: MethodInfo[] = [
  { id: "cash", label: "Cash", color: "#f5a524", hint: "Always on." },
  { id: "qrph", label: "QR Ph", color: "#e2574c", qr: true, statement: "From the merchant app", hint: "One merchant QR that GCash, Maya and bank apps can scan." },
  { id: "gcash", label: "GCash", color: "#3b9be8", qr: true, statement: "From the GCash history", hint: "Staff type the reference number at checkout." },
  { id: "maya", label: "Maya", color: "#3fbf7f", qr: true, statement: "From the Maya history", hint: "Staff type the reference number at checkout." },
  { id: "bank", label: "Bank transfer", color: "#9aa4b2", qr: true, statement: "From the bank history", hint: "InstaPay or PESONet to the shop's account." },
  { id: "card", label: "Card", color: "#8e6bd8", statement: "From the terminal slip", hint: "Switch on only if the shop has a card machine." },
];

export const methodLabel = (id: PayMethod) => METHODS.find((m) => m.id === id)?.label ?? id;
/** e-wallets and transfers cannot be checked later without their reference number */
export const needsRef = (id: PayMethod) => !!METHODS.find((m) => m.id === id)?.qr;

/** What the shop takes. Cash is always accepted; GCash on until switched off; the rest only once switched on. */
export const paymentOptions = (s: Settings): PaymentOptions => ({ gcash: true, card: false, cards: ["visa", "mastercard"], ...s.payments });

export const accepted = (s: Settings): MethodInfo[] => {
  const p = paymentOptions(s);
  return METHODS.filter((m) => m.id === "cash" || p[m.id]);
};

/** methods worth listing in a report: switched on now, or with money in the period */
export const inUse = (s: Settings, totals: Record<PayMethod, number>) => {
  const on = accepted(s);
  return METHODS.filter((m) => on.includes(m) || totals[m.id] > 0);
};

/** the shop's own name, number and QR for one method (GCash keeps its older field names) */
export const accountOf = (s: Settings, id: PayMethod): PayAccount => {
  const p = paymentOptions(s);
  return id === "gcash" ? { name: p.gcashName, number: p.gcashNumber, qr: p.gcashQr } : p.accounts?.[id] ?? {};
};

export const withAccount = (p: PaymentOptions, id: PayMethod, patch: PayAccount): Partial<PaymentOptions> => {
  if (id !== "gcash") return { accounts: { ...p.accounts, [id]: { ...p.accounts?.[id], ...patch } } };
  const out: Partial<PaymentOptions> = {};
  if ("name" in patch) out.gcashName = patch.name;
  if ("number" in patch) out.gcashNumber = patch.number;
  if ("qr" in patch) out.gcashQr = patch.qr;
  return out;
};

const plain = (ref: string) => ref.replace(/[^a-z0-9]/gi, "").toLowerCase();

/** the earlier bill that already used this reference number, if any */
export const refUsedOn = (bills: Bill[], ref: string): Bill | undefined => {
  const want = plain(ref);
  return want ? bills.find((b) => b.payments.some((p) => p.ref && plain(p.ref) === want)) : undefined;
};

/** what the statement showed at closing time, including shifts saved before every method was checked */
export const statementTotal = (s: Shift, id: PayMethod): number | undefined =>
  s.counted?.[id] ?? (id === "gcash" ? s.countedGcash : id === "card" ? s.countedCard : undefined);
