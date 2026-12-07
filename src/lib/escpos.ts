import type { Bill, Settings } from "./types";
import { methodLabel } from "./payments";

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

/** A one-bit picture for GS v 0: `bytes` bytes per row, `rows` rows. */
export interface Raster { bytes: number; rows: number; data: Uint8Array }

/** The shop logo as black dots for the thermal printer. Browser only; null if it cannot be loaded. */
export async function logoRaster(cols: number): Promise<Raster | null> {
  try {
    const img = new Image();
    img.src = "/brand/logo-white.png";
    await img.decode();
    const w = cols <= 32 ? 256 : 320;
    const h = Math.round((img.height / img.width) * w);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const bytes = w / 8;
    const data = new Uint8Array(bytes * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4 + 3] > 100) data[y * bytes + (x >> 3)] |= 0x80 >> (x & 7); // the logo is a cut-out: anything not see-through prints
      }
    }
    return { bytes, rows: h, data };
  } catch {
    return null;
  }
}

function wrap(text: string, cols: number): string[] {
  const out: string[] = [];
  let line = "";
  for (let word of ascii(text).split(" ")) {
    while (word.length > cols) { if (line) { out.push(line); line = ""; } out.push(word.slice(0, cols)); word = word.slice(cols); }
    if (!line) line = word;
    else if (line.length + 1 + word.length <= cols) line += " " + word;
    else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  return out;
}

/** ESC/POS bytes for an acknowledgement receipt. cols: 32 for 58 mm paper, 42 or 48 for 80 mm. */
export function receiptBytes(bill: Bill, s: Settings, cols: number, drawer: boolean, logo?: Raster | null): Uint8Array {
  const o = new Buf().raw(ESC, 0x40);
  if (drawer) o.raw(ESC, 0x70, 0x00, 0x19, 0xfa);
  const rule = "-".repeat(cols);
  o.align(1);
  if (logo) {
    o.raw(GS, 0x76, 0x30, 0x00, logo.bytes & 0xff, logo.bytes >> 8, logo.rows & 0xff, logo.rows >> 8);
    for (const b of logo.data) o.b.push(b);
    o.line().bold(true).line(s.businessName).bold(false);
  } else o.bold(true).size(true).line(s.businessName).size(false).bold(false);
  if (s.address) o.line(s.address);
  if (s.phone) o.line(s.phone);
  o.line().bold(true).line("ACKNOWLEDGEMENT RECEIPT").bold(false);
  if (bill.service) {
    const big = bill.service.length <= cols / 2; // double size only if it fits on one line
    o.bold(true).size(big).line(bill.service).size(false).bold(false);
  }
  o.align(0);
  o.line(rule);
  o.line(`Bill #${String(bill.no).padStart(5, "0")}`);
  o.line(new Date(bill.at).toLocaleString("en-PH"));
  o.line(bill.tableLabel);
  o.line(`Cashier: ${bill.cashier}`);
  o.line(rule);
  const mixed = bill.service?.includes("+");
  for (const l of bill.lines) {
    const label = (l.qty > 1 ? `${l.qty}x ` : "") + l.label + (mixed && l.takeout ? " (TAKE OUT)" : "");
    const price = money(l.amount);
    const rows = wrap(label, cols - price.length - 1);
    o.line(pair(rows[0] ?? "", price, cols));
    for (const r of rows.slice(1)) o.line(r);
    if (l.note) for (const r of wrap("* " + l.note, cols - 2)) o.line("  " + r);
  }
  o.line(rule);
  if (bill.discount > 0) o.line(pair(bill.discountLabel || "Discount", "-" + money(bill.discount), cols));
  o.bold(true).size(true);
  const tc = Math.floor(cols / 2);
  o.line(pair("TOTAL", money(bill.total), tc));
  o.size(false).bold(false);
  for (const p of bill.payments) {
    if (bill.tendered && p.method === "cash") continue; // shown as cash received below
    o.line(pair(methodLabel(p.method).toUpperCase() + (p.ref ? ` ${p.ref}` : ""), money(p.amount), cols));
  }
  if (bill.tendered) {
    o.bold(true).line(pair("CASH RECEIVED", money(bill.tendered), cols)).line(pair("CHANGE", money(bill.change), cols)).bold(false);
  }
  if (bill.notes?.length) {
    o.line(rule).bold(true).line("NOTES").bold(false);
    for (const n of bill.notes) for (const r of wrap("- " + n, cols)) o.line(r);
  }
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
