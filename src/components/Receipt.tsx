"use client";
/* eslint-disable @next/next/no-img-element */
import { createPortal } from "react-dom";
import type { Bill, Settings } from "@/lib/types";
import { methodLabel } from "@/lib/payments";

const Row = ({ k, v, bold, size }: { k: string; v: string; bold?: boolean; size?: number }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontWeight: bold ? 700 : 400, fontSize: size }}>
    <span style={{ minWidth: 0 }}>{k}</span><span style={{ whiteSpace: "nowrap" }}>{v}</span>
  </div>
);
const Rule = () => <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />;

/** The receipt as it is printed: used both for the on-screen preview and for browser printing. */
export function ReceiptPaper({ bill, settings }: { bill: Bill; settings: Settings }) {
  const money = (n: number) => n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const mixed = bill.service?.includes("+");
  return (
    <div style={{ fontFamily: "'Courier New', monospace", fontSize: 12, lineHeight: 1.35, color: "#000" }}>
      {/* the white logo turned black for paper */}
      <img src="/brand/logo-white.png" alt="" style={{ display: "block", width: "70%", margin: "0 auto 4px", filter: "brightness(0)" }} />
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: 14 }}>{settings.businessName}</div>
      <div style={{ textAlign: "center" }}>{settings.address}</div>
      {settings.phone && <div style={{ textAlign: "center" }}>{settings.phone}</div>}
      <div style={{ textAlign: "center", margin: "4px 0" }}>ACKNOWLEDGEMENT RECEIPT</div>
      {bill.service && <div style={{ textAlign: "center", fontWeight: 700, fontSize: 16, border: "2px solid #000", padding: "2px 0", margin: "4px 0" }}>{bill.service}</div>}
      <div>Bill #{String(bill.no).padStart(5, "0")}</div>
      <div>{new Date(bill.at).toLocaleString("en-PH")}</div>
      <div>{bill.tableLabel}</div>
      <div>Cashier: {bill.cashier}</div>
      <Rule />
      {bill.lines.map((l, i) => (
        <div key={i}>
          <Row k={(l.qty > 1 ? `${l.qty}x ` : "") + l.label + (mixed && l.takeout ? " (TAKE OUT)" : "")} v={money(l.amount)} />
          {l.note && <div style={{ paddingLeft: 12, fontSize: 11 }}>* {l.note}</div>}
        </div>
      ))}
      <Rule />
      {bill.discount > 0 && <Row k={bill.discountLabel || "Discount"} v={"-" + money(bill.discount)} />}
      <Row k="TOTAL" v={money(bill.total)} bold size={16} />
      {/* with cash, show what the guest handed over rather than the amount kept */}
      {bill.payments.filter((p) => !bill.tendered || p.method !== "cash").map((p, i) => (
        <Row key={i} k={methodLabel(p.method).toUpperCase() + (p.ref ? ` (${p.ref})` : "")} v={money(p.amount)} />
      ))}
      {bill.tendered ? <><Row k="CASH RECEIVED" v={money(bill.tendered)} bold /><Row k="CHANGE" v={money(bill.change)} bold /></> : null}
      {!!bill.notes?.length && (
        <>
          <Rule />
          <div style={{ fontWeight: 700 }}>NOTES</div>
          {bill.notes.map((n, i) => <div key={i}>- {n}</div>)}
        </>
      )}
      <Rule />
      <div style={{ textAlign: "center" }}>{settings.receiptFooter}</div>
      <div style={{ textAlign: "center", fontSize: 10, marginTop: 4 }}>This is not an official receipt.</div>
    </div>
  );
}

/** Hidden on screen; this is what the browser prints when no thermal printer agent is used. */
export function PrintReceipt({ bill, settings }: { bill: Bill; settings: Settings }) {
  if (typeof document === "undefined") return null;
  return createPortal(<div id="receipt"><ReceiptPaper bill={bill} settings={settings} /></div>, document.body);
}

/** On-screen paper preview, plus the printable copy. */
export function ReceiptPreview({ bill, settings, className = "" }: { bill: Bill; settings: Settings; className?: string }) {
  return (
    <>
      <div className={"mx-auto max-w-72 rounded-lg bg-white p-4 text-left shadow-xl " + className}><ReceiptPaper bill={bill} settings={settings} /></div>
      <PrintReceipt bill={bill} settings={settings} />
    </>
  );
}
