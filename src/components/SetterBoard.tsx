"use client";
import { Bell, Check } from "lucide-react";
import { actions, activeSessionFor, useDB } from "@/lib/store";
import { fmtDur, fmtTime, playedMs } from "@/lib/billing";
import { CALL_LABEL, CALL_ROLES, openCalls } from "@/lib/calls";
import { useUser } from "@/lib/useUser";
import { Btn, cx, useNow } from "./ui";
import { PoolBall } from "./Floor";

/** What the setter needs: which table is calling, and which tables are in play. No money here. */
export default function SetterBoard() {
  const d = useDB();
  const now = useNow(1000);
  const user = useUser();
  const calls = openCalls(d.tables).filter((c) => CALL_ROLES[c.kind].includes("setter"));
  const playing = d.tables.flatMap((t) => {
    const s = activeSessionFor(d, t.id);
    return s && s.status === "active" ? [{ t, s }] : [];
  });
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl font-black tracking-tight">Setter</h1>
      <p className="mb-5 text-sm text-mute">Tables asking for you show here first.</p>

      {calls.length === 0 && (
        <div className="grid place-items-center rounded-3xl border border-dashed border-line py-12 text-center text-mute"><Bell size={30} className="mb-2" />No table is calling.</div>
      )}
      <ul className="space-y-3">
        {calls.map((c) => (
          <li key={c.table.id + c.kind} className={cx("flex flex-wrap items-center gap-4 rounded-3xl border bg-ember/10 p-4", c.by ? "border-line" : "pulse-soft border-ember")}>
            <PoolBall n={c.table.number} className="h-16 w-16" />
            <div className="min-w-0 flex-1">
              <div className="font-display text-2xl font-black">{c.table.name}</div>
              <div className="font-bold text-ember">{CALL_LABEL[c.kind]}</div>
              <div className="text-xs text-mute">{c.by ? `${c.by} is on it` : `${fmtTime(c.at)} · ${Math.max(0, Math.floor((now - c.at) / 60000))} min ago`}</div>
            </div>
            {!c.by && <Btn v="primary" size="lg" onClick={() => actions.takeCall(c.table.id, c.kind, user?.name ?? "Setter")}>I&apos;m on it</Btn>}
            <Btn size="lg" onClick={() => actions.endCall(c.table.id, c.kind)}><Check size={20} className="mr-2 inline -mt-0.5" />Done</Btn>
          </li>
        ))}
      </ul>

      <h2 className="mb-2 mt-7 text-[11px] font-bold uppercase tracking-[.16em] text-mute">In play ({playing.length})</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {playing.map(({ t, s }) => (
          <div key={t.id} className={cx("flex items-center gap-3 rounded-2xl border bg-surface p-3", openCalls([t]).length ? "border-ember" : "border-line")}>
            <PoolBall n={t.number} />
            <div className="min-w-0"><div className="truncate font-bold">{t.name}</div><div className="num text-sm text-mute">{fmtDur(playedMs(s, now))}</div></div>
          </div>
        ))}
        {playing.length === 0 && <p className="col-span-full text-sm text-mute">No tables are playing.</p>}
      </div>
    </div>
  );
}
