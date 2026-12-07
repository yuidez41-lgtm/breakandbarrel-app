import type { Metadata } from "next";
import GuestOrder from "@/components/GuestOrder";

// a customer's page: no staff app install prompt, and not for search engines
export const metadata: Metadata = { title: "Order — Break & Barrel", manifest: null, robots: { index: false } };

export default function Page() {
  return <GuestOrder />;
}
