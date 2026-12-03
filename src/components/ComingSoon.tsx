"use client";
import { useState } from "react";
import { ArrowLeft, CalendarClock, ClipboardList, Hammer, Wallet } from "lucide-react";
import { Logo } from "./Logo";
import { Btn, cx } from "./ui";

const MODULES = [
  { id: "orders", name: "Orders", Icon: ClipboardList, text: "Food and drinks on the table bill, walk-in orders, and the bar and kitchen queue." },
  { id: "bookings", name: "Bookings", Icon: CalendarClock, text: "Reserve a table ahead of time and keep a waitlist when every table is busy." },
  { id: "shift", name: "Shift", Icon: Wallet, text: "Open and close the cash drawer, count the money, and print the shift report." },
] as const;

/** Break & Barrel construction scene: the 8-ball wears a hard hat while the table is being worked on. */
function ConstructionArt() {
  return (
    <svg viewBox="0 0 520 250" className="w-full" role="img" aria-label="An 8-ball in a hard hat behind construction cones on a pool table">
      <defs>
        <radialGradient id="csGlow" cx="50%" cy="55%" r="55%">
          <stop offset="0" stopColor="#f5a524" stopOpacity=".38" />
          <stop offset="1" stopColor="#f5a524" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="csBall" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#5a5a62" />
          <stop offset="1" stopColor="#08080a" />
        </radialGradient>
        <pattern id="csTape" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="14" height="28" fill="#f5a524" />
          <rect x="14" width="14" height="28" fill="#141414" />
        </pattern>
      </defs>
      <rect width="520" height="250" fill="url(#csGlow)" />
      {/* table */}
      <rect x="60" y="120" width="400" height="100" rx="16" fill="#6b4421" />
      <rect x="74" y="132" width="372" height="76" rx="8" fill="#1f6b49" />
      {[[74, 132], [260, 130], [446, 132], [74, 208], [260, 210], [446, 208]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="8" fill="#070707" />)}
      {/* cue leaning */}
      <path d="M388 34 L318 214" stroke="#0e0e0f" strokeWidth="10" strokeLinecap="round" />
      <path d="M388 34 L318 214" stroke="#d9a15a" strokeWidth="5" strokeLinecap="round" />
      <path d="M388 34 L381 52" stroke="#f4f1ea" strokeWidth="5" strokeLinecap="round" />
      {/* 8-ball with hard hat */}
      <ellipse cx="248" cy="188" rx="52" ry="9" fill="#000" opacity=".35" />
      <circle cx="248" cy="134" r="55" fill="url(#csBall)" />
      <circle cx="248" cy="146" r="25" fill="#f4f1ea" />
      <text x="248" y="157" textAnchor="middle" fontSize="31" fontWeight="900" fontFamily="Montserrat, Arial, sans-serif" fill="#0e0e0f">8</text>
      <path d="M196 100 C196 48 300 48 300 100 Z" fill="#f5a524" />
      <path d="M232 56 h32 v44 h-32 Z" fill="#ffc65c" />
      <rect x="184" y="96" width="128" height="14" rx="7" fill="#e8941a" />
      {/* cones */}
      {[132, 366].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="206" rx="34" ry="7" fill="#000" opacity=".35" />
          <rect x={x - 28} y="194" width="56" height="11" rx="3" fill="#c9540f" />
          <path d={`M${x - 19} 196 L${x - 5} 128 h10 L${x + 19} 196 Z`} fill="#e8641b" />
          <path d={`M${x - 14} 172 L${x - 10} 154 h20 L${x + 14} 172 Z`} fill="#f4f1ea" />
        </g>
      ))}
      {/* barrier tape */}
      <rect x="10" y="222" width="500" height="18" rx="3" fill="url(#csTape)" />
    </svg>
  );
}

export default function ComingSoon({ onBack }: { onBack: () => void }) {
  const [sel, setSel] = useState<(typeof MODULES)[number]["id"]>("orders");
  const cur = MODULES.find((m) => m.id === sel)!;
  return (
    <div className="mx-auto max-w-4xl">
      <div className="overflow-hidden rounded-[2rem] border border-amber/30 bg-surface">
        <div className="h-3 bg-[repeating-linear-gradient(45deg,#f5a524_0_14px,#141414_14px_28px)]" />
        <div className="px-5 py-7 text-center sm:px-10">
          <Logo className="mx-auto h-16" />
          <div className="mx-auto mt-3 max-w-lg"><ConstructionArt /></div>
          <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-amber/15 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[.18em] text-amber"><Hammer size={14} />Under construction</div>
          <h1 className="mt-3 font-display text-3xl font-black tracking-tight sm:text-4xl">{cur.name} is coming soon</h1>
          <p className="mx-auto mt-2 max-w-md text-mute">{cur.text}</p>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {MODULES.map((m) => (
              <button key={m.id} onClick={() => setSel(m.id)} className={cx("flex items-center gap-3 rounded-2xl border p-4 text-left transition", sel === m.id ? "border-amber bg-amber/10" : "border-line bg-night hover:border-mute")}>
                <span className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-xl", sel === m.id ? "bg-amber text-night" : "bg-surface2 text-mute")}><m.Icon size={20} /></span>
                <span><span className="block font-semibold">{m.name}</span><span className="block text-xs text-mute">Coming soon</span></span>
              </button>
            ))}
          </div>

          <Btn v="primary" size="lg" className="mt-6" onClick={onBack}><ArrowLeft size={18} className="mr-2 inline -mt-0.5" />Back to the tables</Btn>
        </div>
        <div className="h-3 bg-[repeating-linear-gradient(45deg,#f5a524_0_14px,#141414_14px_28px)]" />
      </div>
    </div>
  );
}
