"use client";

import { useState } from "react";
import { Languages } from "lucide-react";
import type { UiLanguage } from "@/lib/i18n";

interface LanguageToggleProps {
  currentLang: UiLanguage;
  persistToShop?: boolean;
}

export function LanguageToggle({
  currentLang,
  persistToShop = false,
}: LanguageToggleProps) {
  const [switching, setSwitching] = useState(false);

  async function toggle() {
    if (switching) return;
    setSwitching(true);

    const next: UiLanguage = currentLang === "en" ? "ur" : "en";
    document.cookie = `ledgr_lang=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    document.documentElement.dir = next === "ur" ? "rtl" : "ltr";

    if (persistToShop) {
      await fetch("/api/shop/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uiLanguage: next }),
      }).catch(() => {});
    }

    // Full reload guarantees server-rendered strings & dir flip in one click
    window.location.reload();
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={switching}
      aria-label={currentLang === "en" ? "Switch to Urdu" : "Switch to English"}
      className="inline-flex min-h-12 min-w-12 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-semibold text-text transition hover:bg-mint/60 focus-visible:outline-2 focus-visible:outline-ink disabled:opacity-60"
    >
      <Languages className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
      <span className={currentLang === "en" ? "font-urdu" : undefined}>
        {currentLang === "en" ? "اردو" : "EN"}
      </span>
    </button>
  );
}
