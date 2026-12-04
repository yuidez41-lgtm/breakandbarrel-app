import type { Metadata } from "next";
import Kiosk from "@/components/Kiosk";

export const metadata: Metadata = { title: "Break & Barrel Menu" };

export default function KioskPage() {
  return <Kiosk />;
}
