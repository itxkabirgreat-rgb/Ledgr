"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LogOut, RotateCcw, Save } from "lucide-react";
import { formatPhoneDisplay } from "@/lib/phone";
import { t, type UiLanguage } from "@/lib/i18n";
import { useToast } from "@/components/ToastProvider";

interface SettingsClientProps {
  shop: {
    id: string;
    name: string;
    owner_name: string;
    phone: string;
    ui_language: UiLanguage;
    reminder_language: string;
    default_trial_limit_pkr: number;
    is_demo: boolean;
  };
}

export function SettingsClient({ shop }: SettingsClientProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [trialLimit, setTrialLimit] = useState(
    String(shop.default_trial_limit_pkr)
  );
  const [uiLanguage, setUiLanguage] = useState<UiLanguage>(shop.ui_language);
  const [reminderLanguage, setReminderLanguage] = useState(
    shop.reminder_language
  );
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const parsedLimit = Number.parseInt(trialLimit, 10);
    if (Number.isNaN(parsedLimit) || parsedLimit < 0) {
      showToast("Trial limit must be a non-negative integer PKR amount", "error");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/shop/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultTrialLimitPkr: parsedLimit,
          uiLanguage,
          reminderLanguage,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not save settings", "error");
        return;
      }

      document.documentElement.lang = uiLanguage;
      document.documentElement.dir = uiLanguage === "ur" ? "rtl" : "ltr";
      showToast(t(uiLanguage, "saved"), "success");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleResetDemo() {
    if (!shop.is_demo || resetting) return;
    setResetting(true);
    try {
      const res = await fetch("/api/auth/reset-demo", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error ?? "Could not reset demo", "error");
        return;
      }
      showToast("Demo shop reset complete.", "success");
      router.refresh();
    } finally {
      setResetting(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <h1 className="font-display text-xl font-bold text-text">
        {t(uiLanguage, "settingsTitle")}
      </h1>

      <section className="rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <div className="border-b border-border pb-4">
          <div className="font-display text-lg font-bold text-text">
            {shop.name}
          </div>
          <div className="mt-0.5 text-sm text-muted">{shop.owner_name}</div>
          <div className="mt-1 text-xs text-muted" dir="ltr">
            {formatPhoneDisplay(shop.phone)}
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="trialLimit"
              className="mb-1.5 block text-sm font-semibold text-text"
            >
              {t(uiLanguage, "defaultTrialLimit")}
            </label>
            <input
              id="trialLimit"
              type="number"
              inputMode="numeric"
              min={0}
              step={100}
              value={trialLimit}
              onChange={(e) => setTrialLimit(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base font-semibold text-text outline-none focus:border-ink"
            />
          </div>

          <div>
            <label
              htmlFor="uiLanguage"
              className="mb-1.5 block text-sm font-semibold text-text"
            >
              {t(uiLanguage, "uiLanguage")}
            </label>
            <select
              id="uiLanguage"
              value={uiLanguage}
              onChange={(e) => setUiLanguage(e.target.value as UiLanguage)}
              className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
            >
              <option value="en">English (LTR)</option>
              <option value="ur">اردو (RTL)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="reminderLanguage"
              className="mb-1.5 block text-sm font-semibold text-text"
            >
              {t(uiLanguage, "reminderLanguage")}
            </label>
            <select
              id="reminderLanguage"
              value={reminderLanguage}
              onChange={(e) => setReminderLanguage(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
            >
              <option value="roman-ur">Roman Urdu</option>
              <option value="ur">اردو (Urdu Script)</option>
              <option value="en">English</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 text-base font-semibold text-white hover:bg-ink-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4 text-gold" aria-hidden="true" />
            <span>{saving ? "Saving..." : t(uiLanguage, "saveSettings")}</span>
          </button>
        </form>
      </section>

      {shop.is_demo && (
        <section className="rounded-2xl border border-gold/50 bg-gold/15 p-4">
          <div className="text-sm font-bold text-text">Demo Sandbox Reset</div>
          <p className="mt-1 text-xs text-muted">
            Restore Demo Kiryana Store back to its original 10 fictional
            customers and ~60 entries.
          </p>
          <button
            type="button"
            onClick={handleResetDemo}
            disabled={resetting}
            className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-ink/25 bg-surface px-4 text-sm font-semibold text-ink hover:bg-mint/60 disabled:opacity-60"
          >
            <RotateCcw
              className={`h-4 w-4 ${resetting ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{resetting ? "Resetting..." : t(uiLanguage, "resetDemo")}</span>
          </button>
        </section>
      )}

      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-terracotta/30 bg-surface px-5 text-sm font-semibold text-terracotta hover:bg-terracotta/10 disabled:opacity-60"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        <span>{t(uiLanguage, "logout")}</span>
      </button>
    </div>
  );
}
