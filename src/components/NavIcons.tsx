/* The app's own navigation icons: solid, simple shapes that stay clear at small sizes. */
type P = { size?: number; className?: string };

const Svg = ({ size = 22, className, children }: P & { children: React.ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>{children}</svg>
);

/** The 8-ball. */
export const IconTables = (p: P) => (
  <Svg {...p}>
    <path fillRule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 4.2a4.9 4.9 0 1 0 0 9.8 4.9 4.9 0 0 0 0-9.8Z" />
    <path fillRule="evenodd" d="M12 7.6a1.8 1.8 0 0 1 1.2 3.15 2.05 2.05 0 1 1-2.4 0A1.8 1.8 0 0 1 12 7.6Zm0 1.1a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4Zm0 2.7a.95.95 0 1 0 0 1.9.95.95 0 0 0 0-1.9Z" />
  </Svg>
);

/** A beer mug. */
export const IconOrders = (p: P) => (
  <Svg {...p}>
    <path d="M5 8h11v11.5a2.5 2.5 0 0 1-2.5 2.5h-6A2.5 2.5 0 0 1 5 19.5V8Zm12 2h1.5A2.5 2.5 0 0 1 21 12.500v3a2.500 2.500 0 0 1-2.500 2.500H17v-2.200h1.200a.6.6 0 0 0 .6-.6v-2.400a.6.6 0 0 0-.6-.6H17V10Z" />
    <path d="M7.5 2.5c1.1 0 2 .5 2.6 1.2.5-.7 1.4-1.2 2.4-1.2 1.4 0 2.6 1 2.9 2.3.9.1 1.600.6 1.600 1.400 0 .4-.3.800-.8.800H4.800C4.300 7 4 6.600 4 6.100c0-.9.700-1.600 1.600-1.700.1-1.100.9-1.900 1.900-1.900Z" />
  </Svg>
);

export const IconBookings = (p: P) => (
  <Svg {...p}>
    <path d="M7 2.5a1 1 0 0 1 1 1V5h8V3.500a1 1 0 1 1 2 0V5h.500A2.500 2.500 0 0 1 21 7.500V9H3V7.500A2.500 2.500 0 0 1 5.500 5H6V3.500a1 1 0 0 1 1-1ZM3 10.500h18v8A2.500 2.500 0 0 1 18.500 21h-13A2.500 2.500 0 0 1 3 18.500v-8Zm4 3v3h3v-3H7Z" />
  </Svg>
);

export const IconHistory = (p: P) => (
  <Svg {...p}>
    <path fillRule="evenodd" d="M12 2.500a9.500 9.500 0 1 1 0 19 9.500 9.500 0 0 1 0-19Zm0 3.800a1.100 1.100 0 0 0-1.100 1.100V12c0 .300.100.600.300.800l3 3a1.100 1.100 0 0 0 1.600-1.600l-2.700-2.700V7.400A1.100 1.100 0 0 0 12 6.300Z" />
  </Svg>
);

export const IconSales = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="12" width="4.600" height="9" rx="1.600" />
    <rect x="9.700" y="3" width="4.600" height="18" rx="1.600" />
    <rect x="16.400" y="8" width="4.600" height="13" rx="1.600" />
  </Svg>
);

/** Sliders. */
export const IconSettings = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="5.200" width="18" height="2" rx="1" />
    <rect x="3" y="11" width="18" height="2" rx="1" />
    <rect x="3" y="16.800" width="18" height="2" rx="1" />
    <circle cx="15.500" cy="6.200" r="3" />
    <circle cx="8" cy="12" r="3" />
    <circle cx="13" cy="17.800" r="3" />
  </Svg>
);

export const IconMore = (p: P) => (
  <Svg {...p}>
    <rect x="3.500" y="3.500" width="7.500" height="7.500" rx="2.400" />
    <rect x="13" y="3.500" width="7.500" height="7.500" rx="2.400" />
    <rect x="3.500" y="13" width="7.500" height="7.500" rx="2.400" />
    <rect x="13" y="13" width="7.500" height="7.500" rx="2.400" />
  </Svg>
);
