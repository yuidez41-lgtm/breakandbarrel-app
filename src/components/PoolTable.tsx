import type { TableState } from "@/lib/billing";

/** Standard ball colours, 1 to 15 (9 and up are stripes). */
const COLORS = ["#f6c21c", "#1f5fd0", "#d8311f", "#5f2f99", "#f0731a", "#12864a", "#8c1d2c", "#0d0d0f"];
const colorOf = (n: number) => COLORS[(n > 8 ? n - 9 : n - 1) % 8];

const FELT: Record<TableState, [string, string]> = {
  available: ["#1f8a5b", "#0f5236"],
  playing: ["#24a068", "#12633f"],
  prepaid: ["#24a068", "#12633f"],
  ending: ["#d08a2c", "#8a5312"],
  overtime: ["#c23b40", "#7a1c22"],
  paused: ["#56687e", "#2f3b4b"],
  checkout: ["#a8932f", "#695a14"],
  reserved: ["#6b53b8", "#3d2d78"],
  closed: ["#3a3a40", "#222226"],
};

const W = 240;
const H = 130;
const R = 6.4; // ball radius

function Ball({ x, y, n, uid }: { x: number; y: number; n: number; uid: string }) {
  const cue = n === 0;
  const stripe = n > 8;
  return (
    <g>
      <ellipse cx={x + 1.8} cy={y + 2.6} rx={R} ry={R * 0.82} fill="#000" opacity=".35" />
      <circle cx={x} cy={y} r={R} fill={cue || stripe ? "#f7f3e8" : colorOf(n)} />
      {stripe && <path d={`M${x - R * 0.97} ${y - R * 0.5} H${x + R * 0.97} A${R} ${R} 0 0 1 ${x + R * 0.97} ${y + R * 0.5} H${x - R * 0.97} A${R} ${R} 0 0 1 ${x - R * 0.97} ${y - R * 0.5} Z`} fill={colorOf(n)} />}
      {!cue && <circle cx={x} cy={y} r={R * 0.46} fill="#fbf8f0" />}
      {!cue && <text x={x} y={y + 1.8} textAnchor="middle" fontSize="5" fontWeight="900" fontFamily="Arial, sans-serif" fill="#101012">{n}</text>}
      <circle cx={x} cy={y} r={R} fill={`url(#shade-${uid})`} />
    </g>
  );
}

/** The fifteen balls in a triangle, 8 in the middle, as set up before a break. */
const RACK_ORDER = [1, 9, 2, 10, 8, 3, 11, 7, 14, 4, 5, 13, 15, 6, 12];
function rack() {
  const out: { x: number; y: number; n: number }[] = [];
  let k = 0;
  for (let col = 0; col < 5; col++)
    for (let row = 0; row <= col; row++) out.push({ x: 150 + col * R * 1.75, y: H / 2 - col * R + row * R * 2.02, n: RACK_ORDER[k++] });
  return out;
}

/** A mid-game spread. Seeded by the table number so each table looks different but never jumps between renders. */
function spread(seed: number, count: number) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const out: { x: number; y: number; n: number }[] = [];
  const pool = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15].sort(() => rnd() - 0.5);
  const wanted = [8, ...pool].slice(0, count);
  for (const n of [0, ...wanted]) {
    for (let tries = 0; tries < 60; tries++) {
      const x = 38 + rnd() * (W - 76);
      const y = 35 + rnd() * (H - 70);
      if (out.every((b) => (b.x - x) ** 2 + (b.y - y) ** 2 > (R * 2.5) ** 2)) {
        out.push({ x, y, n });
        break;
      }
    }
  }
  return out;
}

/** A cue lying behind the cue ball, tip towards it. */
function Cue({ x, y, angle }: { x: number; y: number; angle: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <path d={`M${-R - 3} -0.9 L-92 -2.6 V2.6 L${-R - 3} 0.9 Z`} fill="#000" opacity=".3" transform="translate(2 4)" />
      <path d={`M${-R - 3} -0.9 L-62 -1.9 V1.9 L${-R - 3} 0.9 Z`} fill="#e2b878" />
      <path d="M-62 -1.9 L-92 -2.7 V2.7 L-62 1.9 Z" fill="#5a2a14" />
      <rect x="-66" y="-2" width="4" height="4" fill="#d9a62e" />
      <rect x={-R - 6} y="-1" width="3" height="2" fill="#f7f3e8" />
      <rect x={-R - 3} y="-1" width="1.6" height="2" fill="#2f6fd1" />
    </g>
  );
}

const POCKETS: [number, number, number][] = [
  [17, 17, 9.5], [W / 2, 14.5, 8], [W - 17, 17, 9.5],
  [17, H - 17, 9.5], [W / 2, H - 14.5, 8], [W - 17, H - 17, 9.5],
];

/** Top view of a pool table: wood rails with diamonds, cushions, six pockets, and balls that follow the table's state. */
export default function PoolTable({ n, state, className = "" }: { n: number; state: TableState; className?: string }) {
  const uid = `t${n}-${state}`;
  const [light, dark] = FELT[state];
  const racked = state === "available" || state === "reserved";
  const balls = state === "closed" ? [] : racked ? [{ x: 68, y: H / 2, n: 0 }, ...rack()] : spread(n, state === "checkout" ? 3 : 10);
  const cueBall = balls.find((b) => b.n === 0);
  const live = state === "playing" || state === "prepaid" || state === "ending" || state === "overtime";

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className={className} aria-hidden>
      <defs>
        <linearGradient id={`wood-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a8672f" />
          <stop offset=".45" stopColor="#6e3c18" />
          <stop offset="1" stopColor="#3c1e0b" />
        </linearGradient>
        <radialGradient id={`felt-${uid}`} cx=".5" cy=".45" r=".7">
          <stop offset="0" stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </radialGradient>
        <radialGradient id={`shade-${uid}`} cx=".33" cy=".28" r=".8">
          <stop offset="0" stopColor="#fff" stopOpacity=".65" />
          <stop offset=".3" stopColor="#fff" stopOpacity=".08" />
          <stop offset="1" stopColor="#000" stopOpacity=".42" />
        </radialGradient>
      </defs>

      {/* wooden frame */}
      <rect x="0.5" y="0.5" width={W - 1} height={H - 1} rx="15" fill={`url(#wood-${uid})`} />
      <rect x="2" y="2" width={W - 4} height={H - 4} rx="13.5" fill="none" stroke="#e0a766" strokeOpacity=".35" />

      {/* playing surface */}
      <rect x="14" y="14" width={W - 28} height={H - 28} rx="3" fill={`url(#felt-${uid})`} />

      {/* cushions: bevelled rubber between the pockets */}
      {[
        "M26 14 H110 L108 21 H32 Z", `M130 14 H${W - 26} L${W - 32} 21 H132 Z`,
        `M26 ${H - 14} H110 L108 ${H - 21} H32 Z`, `M130 ${H - 14} H${W - 26} L${W - 32} ${H - 21} H132 Z`,
        `M14 26 V${H - 26} L21 ${H - 32} V32 Z`, `M${W - 14} 26 V${H - 26} L${W - 21} ${H - 32} V32 Z`,
      ].map((p) => (
        <path key={p} d={p} fill={dark} stroke="#fff" strokeOpacity=".16" strokeWidth=".8" />
      ))}

      {/* diamond sights on the rails */}
      {[42, 68, 94, 146, 172, 198].flatMap((x) => [[x, 7], [x, H - 7]]).concat([40, H / 2, H - 40].flatMap((y) => [[7, y], [W - 7, y]])).map(([x, y]) => (
        <path key={`${x}-${y}`} d={`M${x} ${y - 2.4} L${x + 1.8} ${y} L${x} ${y + 2.4} L${x - 1.8} ${y} Z`} fill="#f3e6c8" />
      ))}

      {/* head string and spots */}
      <line x1="68" y1="21" x2="68" y2={H - 21} stroke="#fff" strokeOpacity=".16" />
      <circle cx="150" cy={H / 2} r="1.3" fill="#fff" opacity=".35" />

      {/* pockets with metal trim */}
      {POCKETS.map(([x, y, r]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={r + 1.6} fill="#c9a24a" />
          <circle cx={x} cy={y} r={r} fill="#050505" />
          <circle cx={x} cy={y + 1.2} r={r * 0.62} fill="#17110c" />
        </g>
      ))}

      <g opacity={state === "paused" ? 0.55 : 1}>
        {balls.map((b) => <Ball key={b.n} x={b.x} y={b.y} n={b.n} uid={uid} />)}
      </g>
      {cueBall && racked && <Cue x={cueBall.x} y={cueBall.y} angle={0} />}
      {cueBall && live && <Cue x={cueBall.x} y={cueBall.y} angle={cueBall.x < W / 2 ? (n % 2 ? 14 : -16) : 180 + (n % 2 ? -14 : 16)} />}
      {state === "closed" && <line x1="30" y1={H - 32} x2={W - 30} y2="32" stroke="#e2b878" strokeWidth="3" strokeLinecap="round" opacity=".5" />}
    </svg>
  );
}
