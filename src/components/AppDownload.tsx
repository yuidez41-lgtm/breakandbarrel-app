/* eslint-disable @next/next/no-img-element */
"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download } from "lucide-react";
import { Card } from "./ui";

// android/build.sh puts the latest builds in public/downloads
function App({ file, title, hint, last }: { file: string; title: string; hint: string; last: string }) {
  const url = `/downloads/${file}.apk`;
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toDataURL(window.location.origin + url, { width: 440, margin: 2 }).then(setQr).catch(() => setQr(""));
  }, [url]);

  return (
    <Card title={title} hint={hint} className="max-w-3xl">
      <div className="flex flex-wrap items-center gap-5">
        <div className="grid h-52 w-52 shrink-0 place-items-center rounded-2xl bg-white p-2">{qr && <img src={qr} alt={`QR code to download: ${title}`} className="h-full w-full" />}</div>
        <div className="min-w-[14rem] flex-1 space-y-3 text-sm">
          <a href={url} download className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber px-5 font-semibold text-night hover:bg-[#ffb83d]"><Download size={18} />Download the app</a>
          <ol className="list-decimal space-y-1 pl-5 text-mute">
            <li>On the Android device, scan the code and download the file.</li>
            <li>Open it and allow installing from this source when asked.</li>
            <li>{last}</li>
          </ol>
        </div>
      </div>
    </Card>
  );
}

/** The Android app, installed straight from this site (no Play Store). iPhones use "Add to Home Screen". */
export default function AppDownload() {
  return (
    <div className="space-y-4">
      <App file="BreakAndBarrelStaff" title="Android app" hint="For everyone with an account: owner, manager, cashier, waiter, kitchen and setter." last="Open the app and sign in with your own username and password." />
    </div>
  );
}
