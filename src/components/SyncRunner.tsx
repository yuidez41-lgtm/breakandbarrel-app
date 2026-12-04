"use client";
import { useEffect } from "react";
import { startSync, useSyncStatus } from "@/lib/syncClient";

export function SyncRunner() {
  useEffect(() => { startSync(); }, []);
  return null;
}

export function SyncBadge({ className = "" }: { className?: string }) {
  const s = useSyncStatus();
  const map = {
    online: ["bg-ok", "Synced"],
    connecting: ["bg-amber", "Connecting…"],
    offline: ["bg-danger", "Offline"],
    off: ["bg-danger", "Not syncing"],
    locked: ["bg-danger", "Needs sync key"],
  } as const;
  const [dot, label] = map[s.state];
  return (
    <span className={"inline-flex items-center gap-1.5 rounded-full bg-surface2 px-2.5 py-1 text-xs font-semibold " + className} title={s.pending ? `${s.pending} changes waiting to sync` : "All changes saved"}>
      <span className={"h-2 w-2 rounded-full " + dot} />
      {label}{s.pending > 0 ? ` · ${s.pending} waiting` : ""}
    </span>
  );
}
