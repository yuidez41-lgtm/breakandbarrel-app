"use client";
import { useEffect, useRef } from "react";
import { useDB, activeSessionFor } from "@/lib/store";
import { isPaused } from "@/lib/billing";
import { setTableLight, startAgentPolling, useAgent } from "@/lib/agent";
import { useNow } from "./ui";

/**
 * Keeps each table's light in step with its session: on while the clock runs, off when paused, ended or free.
 * It reads the synced data, so a table started from a waiter's phone still lights up at the cashier PC.
 */
export default function AgentRunner() {
  const d = useDB();
  const { ready, local, state } = useAgent();
  const tick = useNow(15000); // also retries lights that failed to switch
  const last = useRef<Map<number, boolean>>(new Map());

  useEffect(() => { startAgentPolling(); }, []);

  // when the agent (re)appears, forget what we sent so every light is brought up to date
  useEffect(() => { if (!ready) last.current.clear(); }, [ready]);

  useEffect(() => {
    if (!ready || !local.lights || state.relays === 0) return;
    for (const t of d.tables) {
      const s = activeSessionFor(d, t.id);
      const want = !!s && s.status === "active" && !isPaused(s);
      if (last.current.get(t.number) === want) continue;
      last.current.set(t.number, want);
      void setTableLight(t.number, want).then((ok) => {
        if (!ok) last.current.delete(t.number); // retry on the next change or poll
      });
    }
  }, [d, ready, local.lights, state.relays, tick]);

  return null;
}
