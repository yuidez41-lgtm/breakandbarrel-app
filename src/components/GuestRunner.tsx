"use client";
import { useEffect } from "react";
import { actions, useDB } from "@/lib/store";
import { toPassOn } from "@/lib/guest";

/** Sends on the orders of phones a waiter has already confirmed. Safe on several devices at once. */
export default function GuestRunner() {
  const d = useDB();
  const ids = toPassOn(d).map((r) => r.id).join(",");
  useEffect(() => {
    if (ids) for (const id of ids.split(",")) actions.acceptRequest(id);
  }, [ids]);
  return null;
}
