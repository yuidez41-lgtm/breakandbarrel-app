"use client";
import { useEffect } from "react";
import { startSync, useSyncStatus } from "@/lib/syncClient";

export function SyncRunner() {
  useEffect(() => { startSync(); }, []);
  return null;
}

/** `dot` keeps a phone header quiet: just a green dot while all is well, words only when something is wrong. */
export function SyncBadge({ className = "", dot: small = false }: { className?: string; dot?: boolean }) {
  const s = useSyncStatus();
  const map = {
    online: ["bg-ok", "Synced"],
    connecting: ["bg-amber", "Connecting…"],
    offline: ["bg-danger", "Offline"],
    off: ["bg-danger", "Not syncing"],
    locked: ["bg-danger", "Not connected"],
  } as const;
  const [dot, label] = map[s.state];
  if (small && s.state === "online" && !s.pending) return <span role="status" aria-label="Synced" title="Synced" className={"mr-1 h-2.5 w-2.5 rounded-full " + dot} />;
  return (
    <span className={"inline-flex items-center gap-1.5 rounded-full bg-surface2 px-2.5 py-1 text-xs font-semibold " + className} title={s.pending ? `${s.pending} changes waiting to sync` : "All changes saved"}>
      <span className={"h-2 w-2 rounded-full " + dot} />
      {label}{s.pending > 0 ? ` · ${s.pending} waiting` : ""}
    </span>
  );
}
