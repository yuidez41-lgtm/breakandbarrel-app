/* eslint-disable @next/next/no-img-element */
"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, ChefHat, Copy, Monitor, Smartphone, TabletSmartphone, Tv } from "lucide-react";
import { useDB } from "@/lib/store";
import { getSyncKey, isDeviceToken, useSyncStatus } from "@/lib/syncClient";
import { Card, cx } from "./ui";

const KINDS = [
  { id: "staff", label: "Staff phone or PC", path: "/", Icon: Monitor },
  { id: "table", label: "Table tablet", path: "/kiosk", Icon: TabletSmartphone },
  { id: "kitchen", label: "Kitchen tablet", path: "/kitchen", Icon: ChefHat },
  { id: "tv", label: "TV wall", path: "/tv", Icon: Tv },
] as const;

/** Scan a code to open a screen on another device, already connected: nobody types the sync key. */
export default function ConnectDevice() {
  const d = useDB();
  const sync = useSyncStatus();
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("staff");
  const [table, setTable] = useState(1);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  const cur = KINDS.find((k) => k.id === kind)!;
  const key = getSyncKey();
  // the key travels after "#", which browsers never send to any server
  const link = origin ? `${origin}${cur.path}${kind === "table" ? `?table=${table}` : ""}${key ? `#key=${encodeURIComponent(key)}` : ""}` : "";
  const local = /\/\/(localhost|127\.0\.0\.1)/.test(origin);

  useEffect(() => {
    if (!link) return;
    QRCode.toDataURL(link, { width: 440, margin: 2 }).then(setQr).catch(() => setQr(""));
  }, [link]);

  return (
    <Card title="Connect another device" hint="Scan the code with the other device's camera. It opens the right screen, already connected.">
      <div className="mb-4 flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <button key={k.id} onClick={() => setKind(k.id)} className={cx("flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition", kind === k.id ? "border-amber bg-amber/10 text-amber" : "border-line text-mute hover:text-ink")}><k.Icon size={16} />{k.label}</button>
        ))}
      </div>
      {kind === "table" && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {d.tables.map((t) => <button key={t.id} onClick={() => setTable(t.number)} aria-label={t.name} className={cx("num h-10 w-10 rounded-lg border text-sm font-bold", table === t.number ? "border-amber bg-amber text-night" : "border-line")}>{t.number}</button>)}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-5">
        <div className="grid h-52 w-52 shrink-0 place-items-center rounded-2xl bg-white p-2">{qr ? <img src={qr} alt={`QR code to open ${cur.label}`} className="h-full w-full" /> : <Smartphone className="text-black/30" size={40} />}</div>
        <div className="min-w-[14rem] flex-1 space-y-3 text-sm">
          <p className="text-mute">1. Open the camera on the other device.<br />2. Point it at the code and tap the link.<br />3. Staff sign in with their username and password.</p>
          <button
            onClick={() => void navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-surface2 px-4 font-semibold hover:bg-line"
          >
            {copied ? <Check size={16} className="text-ok" /> : <Copy size={16} />}{copied ? "Link copied" : "Copy link"}
          </button>
          {local && <p className="text-ember">You opened the app as &quot;localhost&quot;, which only works on this computer. Open it by this computer&apos;s network address or the online link first.</p>}
          {!key && sync.state !== "online" && <p className="text-ember">This device has no sync key yet. Enter it below first, then show the code.</p>}
          {key && <p className="text-xs text-mute">The code gives full access to the shop&apos;s data. Show it only to your own devices, and never post a photo of it.</p>}
          {isDeviceToken(key) && <p className="text-xs text-ember">You are connected through your password, so devices you add from here are signed out when your password changes. For tablets and the TV, show the code from the computer where the sync key was typed.</p>}
        </div>
      </div>
    </Card>
  );
}
