import Link from "next/link";
import { cookies } from "next/headers";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { LanguageToggle } from "@/components/LanguageToggle";
import { LANG_COOKIE_NAME } from "@/lib/auth";
import { isValidUiLanguage, t, type UiLanguage } from "@/lib/i18n";

export default async function LandingPage() {
  const cookieStore = await cookies();
  const rawLang = cookieStore.get(LANG_COOKIE_NAME)?.value;
  const lang: UiLanguage = isValidUiLanguage(rawLang) ? rawLang : "en";

  return (
    <div className="min-h-screen bg-cream text-text">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
        <Logo variant="full" size={40} animated urduLockup />
        <div className="flex items-center gap-2">
          <LanguageToggle currentLang={lang} />
          <Link
            href="/login"
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-text hover:bg-mint/60"
          >
            {t(lang, "signIn")}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
        <section className="rounded-3xl border border-border bg-surface p-6 shadow-sm sm:p-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-mint px-3 py-1 text-xs font-semibold text-ink">
            <Sparkles className="h-3.5 w-3.5 text-ink" aria-hidden="true" />
            <span>{t(lang, "taglineSub")}</span>
          </div>

          <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-text sm:text-5xl">
            {t(lang, "tagline")}
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            {t(lang, "heroSubtitle")}
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/demo"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-ink px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-ink-700"
            >
              <span>{t(lang, "tryDemo")}</span>
              <ArrowRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
            </Link>

            <Link
              href="/login?tab=register"
              className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-ink/25 bg-mint/60 px-6 py-3 text-base font-semibold text-ink transition hover:bg-mint"
            >
              {t(lang, "createShop")}
            </Link>
          </div>
        </section>

        <section className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-border bg-surface p-5">
            <BookOpenCheck className="h-6 w-6 text-ink" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-bold text-text">
              {lang === "ur" ? "واضح کھاتہ" : "Exact PKR balances"}
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              {lang === "ur"
                ? "ادھار، وصولی، اور وعدوں کا درست حساب بغیر کسی الجھن کے۔"
                : "Every credit, payment, and promise tracked in integer PKR with full audit history."}
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5">
            <ShieldCheck className="h-6 w-6 text-ink" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-bold text-text">
              {lang === "ur" ? "ہر اندراج کا ثبوت" : "Proof & dispute flags"}
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              {lang === "ur"
                ? "منسوخ یا متنازع اندراجات واضح طور پر نشان زد رہتے ہیں۔"
                : "Disputed entries stay visible and flagged; voided entries preserve audit trails."}
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5">
            <CheckCircle2 className="h-6 w-6 text-ink" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-bold text-text">
              {lang === "ur" ? "وعدوں کی نگرانی" : "Promise tracking"}
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              {lang === "ur"
                ? "وصولی خودکار طریقے سے پرانے وعدوں پر لاگو ہوتی ہے۔"
                : "Payments cascade FIFO across oldest open promises so overdue accounts stand out."}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
