/* eslint-disable @next/next/no-img-element */
import type { SVGProps } from "react";

/** Pool-ball icon used for nav and states (the "8" ball). */
export function Ball({ size = 20, className = "", ...p }: { size?: number; className?: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden {...p}>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="4.6" fill="currentColor" />
      <text x="12" y="14.6" textAnchor="middle" fontSize="6.4" fontWeight="900" fontFamily="Arial, sans-serif" fill="#0e0e0f">8</text>
    </svg>
  );
}

/** The ball, cue and beer mug on their own (small spaces). */
export function LogoMark({ size = 56 }: { size?: number }) {
  return <img src="/brand/mark.png" alt="Break and Barrel" height={size} style={{ height: size, width: "auto" }} className="drop-shadow-[0_0_12px_rgba(245,165,36,.5)]" />;
}

/** Full Break & Barrel logo, white with transparent background so it sits on any dark surface. */
export function Logo({ compact, className = "" }: { compact?: boolean; className?: string }) {
  return (
    <img
      src="/brand/logo-white.png"
      alt="Break and Barrel Billiards and Resto Bar"
      className={`w-auto drop-shadow-[0_0_14px_rgba(245,165,36,.4)] ${compact ? "h-9" : "h-14"} ${className}`}
    />
  );
}

/** The logo large, on its own (no picture behind it), with a warm glow. For sign-in and welcome screens. */
export function LogoNeon({ className = "" }: { className?: string }) {
  return <img src="/brand/logo-white.png" alt="Break and Barrel Billiards and Resto Bar" className={`h-auto w-full drop-shadow-[0_0_28px_rgba(245,165,36,.55)] ${className}`} />;
}
