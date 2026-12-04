/* eslint-disable @next/next/no-img-element */
"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download } from "lucide-react";
import { Card } from "./ui";

const APK = "/downloads/BreakAndBarrelMenu.apk"; // android/build.sh puts the latest build here

/** The Android app for the table tablets: download it here, or scan the code on the tablet itself. */
export default function AppDownload() {
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toDataURL(window.location.origin + APK, { width: 440, margin: 2 }).then(setQr).catch(() => setQr(""));
  }, []);

  return (
    <Card title="Table menu app for Android" hint="For the tablets on the tables: full screen, stays awake, guests cannot leave it." className="max-w-3xl">
      <div className="flex flex-wrap items-center gap-5">
        <div className="grid h-52 w-52 shrink-0 place-items-center rounded-2xl bg-white p-2">{qr && <img src={qr} alt="QR code to download the Android app" className="h-full w-full" />}</div>
        <div className="min-w-[14rem] flex-1 space-y-3 text-sm">
          <a href={APK} download className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber px-5 font-semibold text-night hover:bg-[#ffb83d]"><Download size={18} />Download the app</a>
          <ol className="list-decimal space-y-1 pl-5 text-mute">
            <li>On the tablet, scan the code and download the file.</li>
            <li>Open it and allow installing from this source when asked.</li>
            <li>Open the app, enter the sync key once, then choose the table number.</li>
          </ol>
          <p className="text-xs text-mute">Android only. Staff phones do not need it: open this site and choose &quot;Add to Home screen&quot; in the browser menu.</p>
        </div>
      </div>
    </Card>
  );
}
