"use client";
import { usePathname } from "next/navigation";
import Pwa from "./Pwa";
import { SyncRunner } from "./SyncRunner";
import AgentRunner from "./AgentRunner";
import GuestRunner from "./GuestRunner";

/** Background jobs of the shop's own devices. A customer's ordering page must never start them. */
export default function StaffOnly() {
  if (usePathname() === "/order") return null;
  return (
    <>
      <Pwa />
      <SyncRunner />
      <AgentRunner />
      <GuestRunner />
    </>
  );
}
