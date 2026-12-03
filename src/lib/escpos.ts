import type { Bill, Settings } from "./types";

const ESC = 0x1b, GS = 0x1d;

const ascii = (s: string) =>
  s.replace(/₱/g, "PHP ").replace(/[–—·]/g, "-").replace(/[^\x20-\x7e]/g, "");

const money = (n: number) => n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

class Buf {
  b: number[] = [];
  raw(...x: number[]) { this.b.push(...x); return this; }
  text(s: string) { for (const c of ascii(s)) this.b.push(c.charCodeAt(0)); return this; }
  line(s = "") { return this.text(s).raw(0x0a); }
  align(a: 0 | 1 | 2) { return this.raw(ESC, 0x61, a); }
  bold(on: boolean) { return this.raw(ESC, 0x45, on ? 1 : 0); }
  size(big: boolean) { return this.raw(GS, 0x21, big ? 0x11 : 0x00); }
}

function pair(l: string, r: string, cols: number) {
  l = ascii(l); r = ascii(r);
  const room = Math.max(1, cols - r.length - 1);
  return (l.length > room ? l.slice(0, room) : l.padEnd(room)) + " " + r;
}

/** ESC/POS bytes for an acknowledgement receipt. cols: 32 for 58 mm paper, 42 or 48 for 80 mm. */
export function receiptBytes(bill: Bill, s: Settings, cols: number, drawer: boolean): Uint8Array {
  const o = new Buf().raw(ESC, 0x40);
  if (drawer) o.raw(ESC, 0x70, 0x00, 0x19, 0xfa);
  const rule = "-".repeat(cols);
  o.align(1).bold(true).size(true).line(s.businessName).size(false).bold(false);
  if (s.address) o.line(s.address);
  if (s.phone) o.line(s.phone);
  o.line().bold(true).line("ACKNOWLEDGEMENT RECEIPT").bold(false).align(0);
  o.line(rule);
  o.line(`Bill #${String(bill.no).padStart(5, "0")}`);
  o.line(new Date(bill.at).toLocaleString("en-PH"));
  o.line(bill.tableLabel);
  o.line(`Cashier: ${bill.cashier}`);
  o.line(rule);
  for (const l of bill.lines) o.line(pair((l.qty > 1 ? `${l.qty}x ` : "") + l.label, money(l.amount), cols));
  o.line(rule);
  if (bill.discount > 0) o.line(pair(bill.discountLabel || "Discount", "-" + money(bill.discount), cols));
  o.bold(true).size(true);
  const tc = Math.floor(cols / 2);
  o.line(pair("TOTAL", money(bill.total), tc));
  o.size(false).bold(false);
  for (const p of bill.payments) o.line(pair(p.method.toUpperCase() + (p.ref ? ` ${p.ref}` : ""), money(p.amount), cols));
  if (bill.change > 0) o.line(pair("CHANGE", money(bill.change), cols));
  o.line(rule).align(1);
  if (s.receiptFooter) o.line(s.receiptFooter);
  o.line("This is not an official receipt.").line().line().line();
  o.raw(GS, 0x56, 0x42, 0x00); // partial cut
  return new Uint8Array(o.b);
}

export const toBase64 = (u: Uint8Array) => {
  let s = "";
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
};
