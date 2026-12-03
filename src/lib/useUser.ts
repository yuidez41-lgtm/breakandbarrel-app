"use client";
import { useAuthId, useDB } from "./store";
import type { Staff } from "./types";

export function useUser(): Staff | null {
  const d = useDB();
  const id = useAuthId();
  return d.staff.find((s) => s.id === id) ?? null;
}
