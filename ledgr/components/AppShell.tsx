"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Camera,
  Home,
  MessageCircleQuestion,
  Mic,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  Sun,
  Users,
  WifiOff,
} from "lucide-react";
import { Logo } from "./Logo";
import { LanguageToggle } from "./LanguageToggle";
import { useToast } from "./ToastProvider";
import { features } from "@/lib/features";
import { t, type UiLanguage } from "@/lib/i18n";

interface AppShellProps {
  shopName: string;
  isDemo: boolean;
  lang: UiLanguage;
  children: ReactNode;
}

export function AppShell({ shopName, isDemo, lang, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const [isOffline, setIsOffline] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const stored = localStorage.getItem("ledgr_theme");
    if (stored === "dark") {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
      setDark(true);
    } else if (stored === "light") {
      document.documentElement.classList.add("light");
      document.documentElement.classList.remove("dark");
      setDark(false);
    }
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    if (next) {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
      localStorage.setItem("ledgr_theme", "dark");
    } else {
      document.documentElement.classList.add("light");
      document.documentElement.classList.remove("dark");
      localStorage.setItem("ledgr_theme", "light");
    }
  }

  async function handleResetDemo() {
    if (!isDemo || resetting) return;
    setResetting(true);
    try {
      const res = await fetch("/api/auth/reset-demo", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error ?? "Could not reset demo", "error");
        return;
      }
      showToast("Demo data reset to fresh state.", "success");
      router.refresh();
    } finally {
      setResetting(false);
    }
  }

  const isActive = (href: string) =>
    href === "/shop" ? pathname === "/shop" : pathname.startsWith(href);

  return (
    <div className="min-h-screen bg-cream text-text pb-24">
      {isOffline && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 bg-terracotta px-4 py-2 text-xs font-semibold text-white"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t(lang, "offlineBanner")}</span>
        </div>
      )}

      {isDemo && (
        <div className="border-b border-gold/40 bg-gold/20 px-4 py-2">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 text-xs font-semibold text-text">
            <span className="truncate">{t(lang, "demoBanner")}</span>
            <button
              type="button"
              onClick={handleResetDemo}
              disabled={resetting}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-ink/25 bg-surface px-2.5 py-1 text-xs font-semibold text-ink hover:bg-mint/60 disabled:opacity-50 shrink-0"
            >
              <RotateCcw
                className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{t(lang, "resetDemo")}</span>
            </button>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-4 py-2.5">
          <Link
            href="/shop"
            className="flex min-h-12 min-w-0 items-center gap-2.5"
          >
            <Logo variant="mark" size={36} />
            <div className="min-w-0 text-start">
              <div className="truncate font-display text-sm font-bold text-text">
                {shopName}
              </div>
              <div className="text-[11px] font-medium text-muted">ledgr</div>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 shrink-0">
            {features.photoImport && (
              <Link
                href="/shop/import"
                aria-label={lang === "ur" ? "بہی کھاتہ امپورٹ" : "Import Bahi-Khata photo"}
                className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-border transition ${
                  isActive("/shop/import")
                    ? "bg-mint text-ink"
                    : "bg-surface text-ink hover:bg-mint/60"
                }`}
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-border bg-surface text-text hover:bg-mint/60"
            >
              {dark ? (
                <Sun className="h-4 w-4 text-gold" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-ink" aria-hidden="true" />
              )}
            </button>
            <LanguageToggle currentLang={lang} persistToShop />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl px-4 py-5">{children}</main>

      <nav
        aria-label="Shop navigation"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-border bg-surface/95 backdrop-blur"
      >
        <div
          className={`mx-auto grid max-w-2xl items-center px-1.5 py-1.5 ${
            features.askLedgr ? "grid-cols-5" : "grid-cols-4"
          }`}
        >
          {features.dashboard && (
            <Link
              href="/shop"
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition ${
                isActive("/shop")
                  ? "text-ink bg-mint/70"
                  : "text-muted hover:text-text"
              }`}
            >
              <Home className="h-5 w-5" aria-hidden="true" />
              <span>{t(lang, "navHome")}</span>
            </Link>
          )}

          {features.customers && (
            <Link
              href="/shop/customers"
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition ${
                isActive("/shop/customers")
                  ? "text-ink bg-mint/70"
                  : "text-muted hover:text-text"
              }`}
            >
              <Users className="h-5 w-5" aria-hidden="true" />
              <span>{t(lang, "navCustomers")}</span>
            </Link>
          )}

          <Link
            href={features.voiceEntry ? "/shop/record" : "/shop/customers?new=1"}
            className="flex min-h-12 flex-col items-center justify-center gap-0.5"
            aria-label={features.voiceEntry ? (lang === "ur" ? "بول کر لکھیں" : "Speak") : t(lang, "navAddEntry")}
          >
            <span
              className={`flex h-13 w-13 -mt-4 items-center justify-center rounded-full shadow-md ring-4 ring-surface transition ${
                isActive("/shop/record")
                  ? "bg-ink-700 text-white"
                  : "bg-ink text-white hover:bg-ink-700"
              }`}
            >
              {features.voiceEntry ? (
                <Mic className="h-6 w-6 text-gold" aria-hidden="true" />
              ) : (
                <Plus className="h-6 w-6 text-gold" aria-hidden="true" />
              )}
            </span>
            <span className="text-[11px] font-semibold text-ink">
              {features.voiceEntry
                ? lang === "ur"
                  ? "بولیں"
                  : "Speak"
                : t(lang, "navAddEntry")}
            </span>
          </Link>

          {features.askLedgr && (
            <Link
              href="/shop/ask"
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition ${
                isActive("/shop/ask")
                  ? "text-ink bg-mint/70"
                  : "text-muted hover:text-text"
              }`}
            >
              <MessageCircleQuestion className="h-5 w-5" aria-hidden="true" />
              <span>{lang === "ur" ? "پوچھیں" : "Ask"}</span>
            </Link>
          )}

          {features.settings && (
            <Link
              href="/shop/settings"
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition ${
                isActive("/shop/settings")
                  ? "text-ink bg-mint/70"
                  : "text-muted hover:text-text"
              }`}
            >
              <Settings className="h-5 w-5" aria-hidden="true" />
              <span>{t(lang, "navSettings")}</span>
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}
