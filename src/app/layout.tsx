import type { Metadata, Viewport } from "next";
import { Inter, Montserrat } from "next/font/google";
import "./globals.css";
import Pwa from "@/components/Pwa";
import { SyncRunner } from "@/components/SyncRunner";
import AgentRunner from "@/components/AgentRunner";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const display = Montserrat({ variable: "--font-montserrat", subsets: ["latin"], weight: ["700", "800", "900"] });

export const metadata: Metadata = {
  title: "Break & Barrel — POS & Table Timer",
  description: "Billiards table timers and POS for Break & Barrel Billiards and Resto Bar",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
};
export const viewport: Viewport = { themeColor: "#0e0e0f", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${display.variable} antialiased`}>
        {children}
        <Pwa />
        <SyncRunner />
        <AgentRunner />
      </body>
    </html>
  );
}
