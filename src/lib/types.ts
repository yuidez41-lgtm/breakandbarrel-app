export type Role = "owner" | "manager" | "cashier" | "waiter" | "setter" | "kitchen";

export type CallKind = "setter" | "waiter" | "bill";

export interface TableCall {
  at: number;
  by?: string; // who said "I'm on it"
  doneAt?: number; // finished or cancelled (kept for the anti-spam wait)
}

export interface Staff {
  id: string;
  name: string;
  role: Role;
  pin: string; // quick manager approvals; also the password until one is set
  username?: string;
  passHash?: string;
}

export interface RatePlan {
  id: string;
  name: string;
  hourlyRate: number;
  minimumMins: number;
  roundingMins: number; // 1 = per minute
  graceMins: number;
  v?: number; // 2 = already moved to per-minute billing
}

export interface TableDef {
  id: string;
  number: number;
  name: string;
  group: string;
  ratePlanId: string;
  reservedFor?: { name: string; time: string };
  closed?: boolean; // needs cleaning / out of service
  closedNote?: string;
  calls?: Partial<Record<CallKind, TableCall>>; // buttons the guest pressed on the table tablet
}

export interface Pause {
  from: number;
  to?: number;
  reason: string;
}

export interface Session {
  id: string;
  tableId: string;
  startedAt: number;
  endedAt?: number;
  pauses: Pause[];
  mode: "open" | "prepaid";
  prepaidMins: number; // total prepaid minutes (sum of blocks)
  prepaidPaid: number; // pesos already collected for prepaid blocks
  plan: RatePlan; // snapshot at start
  customer: string;
  status: "active" | "ended" | "billed";
  alerted10?: boolean;
  alerted5?: boolean;
}

export type Service = "dine-in" | "takeout";

export interface OrderItem {
  id: string;
  menuItemId: string;
  name: string;
  qty: number;
  price: number;
  note?: string;
  station: "bar" | "kitchen" | "none";
  status: "new" | "preparing" | "ready" | "served";
  voided?: { reason: string; by: string };
  at: number;
  service?: Service; // unset = dine in
  billId?: string; // already paid on this bill
  kiosk?: boolean; // ordered by the guest on the table tablet
  used?: [string, number][]; // ingredient and quantity for one serving, as the recipe was then
  cost?: number; // cost of one serving at the time
  sentAt?: number; // reached the bar or kitchen
  readyAt?: number;
  servedAt?: number;
}

export interface Tab {
  id: string;
  name: string;
  status: "open" | "billed";
  createdAt: number;
  tableId?: string; // opened from a table tablet before the clock started
}

/** an order sent from a customer's own phone, before it becomes part of the table's bill */
export interface GuestRequest {
  id: string;
  at: number;
  tableId: string;
  sessionId: string;
  phone: string; // a random id kept by that browser, not a phone number
  lines: { menuId: string; name: string; price: number; qty: number; note?: string }[];
  status: "waiting" | "accepted" | "rejected";
  by?: string; // who confirmed or rejected it
}

export interface Order {
  id: string;
  sessionId?: string;
  tabId?: string;
  items: OrderItem[];
}

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  station: "bar" | "kitchen" | "none";
  stock?: number; // undefined = untracked
  active: boolean;
  photo?: string; // small picture as a data URL
  soldOut?: boolean;
  cost?: number; // what one costs the shop, when there is no recipe
  recipe?: RecipeLine[]; // what one serving takes out of stock
}

export interface RecipeLine {
  ingredientId: string;
  qty: number; // in the ingredient's unit
}

export interface Ingredient {
  id: string;
  name: string;
  unit: string; // pc, g, ml, bottle ...
  cost: number; // peso per unit
  low?: number; // warn at or below this
}

export type StockMoveType = "opening" | "delivery" | "waste" | "spill" | "expired" | "staff" | "count";

export interface StockMove {
  id: string;
  at: number;
  ingredientId: string;
  type: StockMoveType;
  qty: number; // + into stock, - out
  cost: number; // peso per unit at that time
  by: string;
  note?: string;
}

export type PayMethod = "cash" | "gcash" | "card" | "maya" | "qrph" | "bank";

export interface Payment {
  method: PayMethod;
  amount: number;
  ref?: string;
}

export interface BillLine {
  label: string;
  qty: number;
  amount: number;
  note?: string;
  takeout?: boolean;
}

export interface Bill {
  id: string;
  no: number;
  at: number;
  sessionId?: string;
  tabId?: string;
  tableLabel: string;
  lines: BillLine[];
  timeCharge: number;
  itemsTotal: number;
  discountLabel: string;
  discount: number;
  total: number;
  payments: Payment[];
  change: number;
  cashier: string;
  shiftId?: string;
  minutes?: number;
  tendered?: number; // cash handed over by the guest
  service?: string; // "DINE IN", "TAKE OUT" or both
  notes?: string[]; // reasons and messages printed on the receipt
}

export interface CashMove {
  id: string;
  at: number;
  amount: number; // + in, - out
  reason: string;
  by: string;
}

export interface Shift {
  id: string;
  openedAt: number;
  openedBy: string;
  startingCash: number;
  cashMoves: CashMove[];
  closedAt?: number;
  closedBy?: string;
  countedCash?: number;
  expectedCash?: number;
  variance?: number;
  countedGcash?: number; // what the GCash and card statements really show
  countedCard?: number;
  counted?: Partial<Record<PayMethod, number>>; // statement totals for every non-cash method
}

export interface Reservation {
  id: string;
  tableId?: string;
  name: string;
  phone: string;
  time: string;
  date?: string; // yyyy-mm-dd; unset = the day it was made
  partySize: number;
  status: "booked" | "seated" | "cancelled" | "waitlist";
  createdAt?: number;
}

export interface AuditLog {
  id: string;
  at: number;
  actor: string;
  action: string;
  target: string;
  detail?: string;
}

export interface PaymentOptions {
  gcash: boolean;
  card: boolean;
  cards: string[]; // card brands taken
  gcashName?: string;
  gcashNumber?: string;
  gcashQr?: string; // the shop's own GCash QR, as a picture
  maya?: boolean;
  qrph?: boolean;
  bank?: boolean;
  accounts?: Partial<Record<PayMethod, PayAccount>>;
}

export interface PayAccount {
  name?: string;
  number?: string;
  qr?: string;
}

export interface Settings {
  payments?: PaymentOptions;
  businessName: string;
  address: string;
  phone: string;
  receiptFooter: string;
  nextBillNo: number;
  scDiscountPct: number;
  soundOn: boolean;
}

export interface DB {
  requests: GuestRequest[];
  settings: Settings;
  staff: Staff[];
  ratePlans: RatePlan[];
  tables: TableDef[];
  sessions: Session[];
  tabs: Tab[];
  orders: Order[];
  menu: MenuItem[];
  bills: Bill[];
  shifts: Shift[];
  reservations: Reservation[];
  audit: AuditLog[];
  ingredients: Ingredient[];
  stockMoves: StockMove[];
}
