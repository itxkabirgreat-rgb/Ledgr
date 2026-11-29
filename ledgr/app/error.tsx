"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Logo } from "@/components/Logo";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled app error:", error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream px-4 text-center">
      <Logo variant="mark" size={56} />
      <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-terracotta/15 px-3 py-1 text-xs font-semibold text-terracotta">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        <span>Something went wrong</span>
      </div>
      <h1 className="mt-3 font-display text-2xl font-bold text-text">
        We couldn&apos;t load this screen
      </h1>
      <p className="mt-2 max-w-sm text-sm text-muted">
        Your ledger data is safe. Tap below to try again.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-ink px-6 text-sm font-semibold text-white hover:bg-ink-700"
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        <span>Try Again</span>
      </button>
    </div>
  );
}
