"use client";
import { useState } from "react";
import QRCode from "qrcode";
import { Printer } from "lucide-react";
import { useDB } from "@/lib/store";
import { Btn, Card } from "./ui";

/** One printable card per table. The code only opens the customer ordering page: it holds no key. */
export default function TableQrCodes() {
  const d = useDB();
  const [error, setError] = useState("");

  const print = async () => {
    // opened before any waiting, or the browser treats it as a pop-up
    const w = window.open("", "_blank");
    if (!w) return setError("Allow pop-ups for this site, then try again.");
    setError("");
    const cards = await Promise.all(
      d.tables.map(async (t) => ({ n: t.number, src: await QRCode.toDataURL(`${window.location.origin}/order?table=${t.number}`, { width: 600, margin: 2 }) }))
    );
    w.document.write(`<!doctype html><title>Table QR codes</title><style>
      body{font-family:system-ui,sans-serif;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:8mm;padding:8mm;color:#000}
      div{border:2px solid #000;border-radius:6mm;padding:5mm;text-align:center;break-inside:avoid}
      img{width:100%;max-width:65mm}h1{margin:0;font-size:22pt}p{margin:2mm 0 0;font-size:12pt}
    </style>${cards.map((c) => `<div><h1>Table ${c.n}</h1><img src="${c.src}"><p><b>Scan to order</b></p><p>You pay with your table bill.</p></div>`).join("")}`);
    w.document.close();
    setTimeout(() => w.print(), 400);
  };

  return (
    <Card title="Customer ordering QR codes" hint="Guests scan the code on their table and order on their own phone. A waiter confirms each new phone once.">
      <Btn v="primary" onClick={() => void print()}><Printer size={16} className="mr-1.5 inline -mt-0.5" />Print all table codes</Btn>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <p className="mt-2 text-xs text-mute">Print from the live website, so the codes point to the right address.</p>
    </Card>
  );
}
