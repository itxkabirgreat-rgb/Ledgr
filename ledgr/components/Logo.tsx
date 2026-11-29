"use client";

import { useEffect, useState } from "react";

export interface LogoProps {
  variant?: "mark" | "full" | "mono";
  size?: number;
  animated?: boolean;
  recording?: boolean;
  urduLockup?: boolean;
  className?: string;
}

const INTRO_SEEN_KEY = "ledgr_logo_intro_seen";

/**
 * Ledgr Brand Logo
 * Mark (viewBox 0 0 64 64):
 * - Rounded square rx=16 fill ink (#0B3D2E, or currentColor in mono)
 * - "L" stroke path "M22 14v30h24" in cream (#FBF6E9), stroke-width 7, round caps/joins
 * - Gold "promise dot" circle cx=44 cy=22 r=5 (#F2B63D)
 * Wordmark: lowercase "ledgr" in Sora 700, tracking -0.04em, optional Urdu lockup.
 */
export function Logo({
  variant = "full",
  size = 40,
  animated = false,
  recording = false,
  urduLockup = false,
  className = "",
}: LogoProps) {
  const [playIntro, setPlayIntro] = useState(false);

  useEffect(() => {
    if (!animated) return;
    try {
      const seen = sessionStorage.getItem(INTRO_SEEN_KEY);
      if (!seen) {
        setPlayIntro(true);
        sessionStorage.setItem(INTRO_SEEN_KEY, "1");
      }
    } catch {
      setPlayIntro(true);
    }
  }, [animated]);

  const isMono = variant === "mono";
  const bgFill = isMono ? "currentColor" : "var(--ledgr-ink, #0B3D2E)";
  const strokeColor = isMono ? "var(--ledgr-cream, #FBF6E9)" : "#FBF6E9";
  const dotFill = isMono ? "var(--ledgr-cream, #FBF6E9)" : "#F2B63D";

  const mark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Ledgr logo"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="16" fill={bgFill} />
      <path
        d="M22 14v30h24"
        stroke={strokeColor}
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={playIntro ? "ledgr-l-animate" : undefined}
      />
      <circle
        cx="44"
        cy="22"
        r="5"
        fill={dotFill}
        className={
          recording
            ? "ledgr-dot-recording"
            : playIntro
              ? "ledgr-dot-animate"
              : undefined
        }
      />
    </svg>
  );

  if (variant === "mark") {
    return <span className={`inline-flex items-center ${className}`}>{mark}</span>;
  }

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`} dir="ltr">
      {mark}
      <span className="flex flex-col leading-none">
        <span
          className="font-display font-bold tracking-[-0.04em] text-text"
          style={{ fontSize: Math.max(20, Math.round(size * 0.62)) }}
        >
          ledgr
        </span>
        {urduLockup && (
          <span
            className="font-urdu text-xs text-muted mt-0.5 leading-tight"
            dir="rtl"
          >
            لیجر
          </span>
        )}
      </span>
    </span>
  );
}
