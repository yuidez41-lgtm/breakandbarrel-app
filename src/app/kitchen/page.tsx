"use client";
import { useEffect, useState } from "react";
import StationBoard from "@/components/StationBoard";
import { Logo } from "@/components/Logo";
import { SyncBadge } from "@/components/SyncRunner";

/** Full screen for a tablet or TV in the kitchen (add ?station=bar for the drinks counter). No sign-in, no prices. */
export default function KitchenPage() {
  const [start, setStart] = useState<"kitchen" | "bar" | null>(null);
  useEffect(() => setStart(new URLSearchParams(window.location.search).get("station") === "bar" ? "bar" : "kitchen"), []);
  return (
    <main className="min-h-dvh p-4 lg:p-6">
      <header className="mb-4 flex items-center justify-between gap-3"><Logo className="h-14" /><SyncBadge /></header>
      {start && <StationBoard start={start} />}
    </main>
  );
}
