import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  Clock,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { getSession, LANG_COOKIE_NAME } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { computeBalance, formatPKR, type BalanceEntry } from "@/lib/balance";
import { derivePromiseState, type StoredPromiseStatus } from "@/lib/promises";
import { formatDateDisplay, todayKarachi } from "@/lib/dates";
import { isValidUiLanguage, t, type UiLanguage } from "@/lib/i18n";
import { StatusChip } from "@/components/StatusChip";

type DashboardEntryRow = BalanceEntry & {
  customer_id: string;
  occurred_on: string;
};

interface DashboardPromiseRow {
  id: string;
  customer_id: string;
  customer_name: string;
  promised_date: string;
  promised_amount_pkr: number;
  paid_pkr: number;
  status: StoredPromiseStatus;
  resolved_at: string | null;
}

interface RecentEntryRow {
  id: string;
  customer_id: string;
  customer_name: string;
  type: "credit" | "payment";
  amount_pkr: number;
  note: string;
  occurred_on: string;
  status: "recorded" | "confirmed" | "disputed" | "void";
}

interface DisputedItemRow {
  id: string;
  customer_id: string;
  customer_name: string;
  amount_pkr: number;
  occurred_on: string;
}

interface StaleConfirmRow {
  id: string;
  entry_id: string;
  customer_id: string;
  customer_name: string;
  amount_pkr: number;
  sent_at: string;
}

export default async function ShopDashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const cookieStore = await cookies();
  const rawLang = cookieStore.get(LANG_COOKIE_NAME)?.value;
  const lang: UiLanguage = isValidUiLanguage(rawLang) ? rawLang : "en";

  const sql = getSql();
  const now = new Date();
  const today = todayKarachi(now);
  const twoDaysAgoIso = new Date(
    now.getTime() - 2 * 24 * 60 * 60 * 1000
  ).toISOString();

  const [
    rawEntries,
    rawPromises,
    rawRecentEntries,
    rawDisputes,
    rawStaleConfirms,
  ] = await Promise.all([
    sql`
      SELECT customer_id, type, amount_pkr, status, occurred_on::text AS occurred_on
      FROM entries
      WHERE shop_id = ${session.shopId}
    `,
    sql`
      SELECT p.id, p.customer_id, c.name AS customer_name,
             p.promised_date::text AS promised_date, p.promised_amount_pkr,
             p.paid_pkr, p.status, p.resolved_at
      FROM promises p
      INNER JOIN customers c ON c.id = p.customer_id AND c.shop_id = ${session.shopId}
      WHERE p.shop_id = ${session.shopId}
        AND p.status != 'void'
      ORDER BY p.promised_date ASC
    `,
    sql`
      SELECT e.id, e.customer_id, c.name AS customer_name, e.type, e.amount_pkr,
             e.note, e.occurred_on::text AS occurred_on, e.status
      FROM entries e
      INNER JOIN customers c
        ON c.id = e.customer_id AND c.shop_id = ${session.shopId}
      WHERE e.shop_id = ${session.shopId}
      ORDER BY e.occurred_on DESC, e.created_at DESC
      LIMIT 8
    `,
    sql`
      SELECT e.id, e.customer_id, c.name AS customer_name, e.amount_pkr,
             e.occurred_on::text AS occurred_on
      FROM entries e
      INNER JOIN customers c ON c.id = e.customer_id AND c.shop_id = ${session.shopId}
      WHERE e.shop_id = ${session.shopId}
        AND e.status = 'disputed'
      ORDER BY e.occurred_on DESC
      LIMIT 5
    `,
    sql`
      SELECT cf.id, cf.entry_id, e.customer_id, c.name AS customer_name,
             e.amount_pkr, cf.sent_at
      FROM confirmations cf
      INNER JOIN entries e ON e.id = cf.entry_id AND e.shop_id = ${session.shopId}
      INNER JOIN customers c ON c.id = e.customer_id AND c.shop_id = ${session.shopId}
      WHERE cf.shop_id = ${session.shopId}
        AND cf.status = 'pending'
        AND e.status != 'void'
        AND cf.sent_at IS NOT NULL
        AND cf.sent_at < ${twoDaysAgoIso}::timestamptz
      ORDER BY cf.sent_at ASC
      LIMIT 5
    `,
  ]);

  const entries = rawEntries as DashboardEntryRow[];
  const promises = rawPromises as DashboardPromiseRow[];
  const recentEntries = rawRecentEntries as RecentEntryRow[];
  const disputes = rawDisputes as DisputedItemRow[];
  const staleConfirms = rawStaleConfirms as StaleConfirmRow[];

  const byCustomer = new Map<string, BalanceEntry[]>();
  let todaysEntriesCount = 0;

  for (const e of entries) {
    const list = byCustomer.get(e.customer_id) ?? [];
    list.push(e);
    byCustomer.set(e.customer_id, list);
    if (e.status !== "void" && e.occurred_on === today) {
      todaysEntriesCount += 1;
    }
  }

  let totalReceivablePkr = 0;
  for (const custEntries of byCustomer.values()) {
    const bal = computeBalance(custEntries);
    if (bal > 0) totalReceivablePkr += bal;
  }

  const brokenPromises = promises.filter(
    (p) => derivePromiseState(p, now) === "broken"
  );
  const overduePromisesCount = brokenPromises.length;

  const hasAttentionItems =
    disputes.length > 0 ||
    staleConfirms.length > 0 ||
    brokenPromises.length > 0;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-display text-xl font-bold text-text">
          {t(lang, "dashboardTitle")}
        </h1>
        <span className="text-xs font-medium text-muted">
          {formatDateDisplay(today, lang)}
        </span>
      </div>

      {/* Primary KPI: Total Receivable */}
      <section className="rounded-3xl bg-ink p-5 text-white shadow-sm">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-mint">
          <Wallet className="h-4 w-4 text-gold" aria-hidden="true" />
          <span>{t(lang, "totalReceivable")}</span>
        </div>
        <div className="mt-2 font-display text-3xl font-bold tracking-tight">
          {formatPKR(totalReceivablePkr, { lang })}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-4">
          <div className="rounded-2xl bg-white/10 p-3">
            <div className="flex items-center gap-1.5 text-xs text-mint">
              <AlertTriangle className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
              <span>{t(lang, "overduePromises")}</span>
            </div>
            <div className="mt-1 font-display text-xl font-bold">
              {overduePromisesCount}
            </div>
          </div>

          <div className="rounded-2xl bg-white/10 p-3">
            <div className="flex items-center gap-1.5 text-xs text-mint">
              <CalendarClock className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
              <span>{t(lang, "todaysEntries")}</span>
            </div>
            <div className="mt-1 font-display text-xl font-bold">
              {todaysEntriesCount}
            </div>
          </div>
        </div>
      </section>

      {/* Needs Attention (F3 disputes, >2d unanswered confirmations, broken promises) */}
      <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-text">
            <AlertTriangle className="h-4 w-4 text-terracotta" aria-hidden="true" />
            <h2>{t(lang, "needsAttention")}</h2>
          </div>
          <span className="text-xs font-semibold text-muted">
            {disputes.length + staleConfirms.length + brokenPromises.length}
          </span>
        </div>

        {!hasAttentionItems ? (
          <p className="mt-2 text-xs text-muted">
            {lang === "ur"
              ? "سب حسابات درست ہیں — کوئی متنازع اندراج یا گزرا ہوا وعدہ نہیں۔"
              : "All clear — no disputes, stale confirmations, or broken promises."}
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {disputes.map((d) => (
              <li key={`disp-${d.id}`}>
                <Link
                  href={`/shop/customers/${d.customer_id}`}
                  className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-terracotta/30 bg-terracotta/8 px-3 py-2 text-xs hover:bg-terracotta/15"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-terracotta" aria-hidden="true" />
                    <span className="truncate font-semibold text-text">
                      {d.customer_name} ·{" "}
                      {lang === "ur" ? "متنازع اندراج" : "Disputed entry"}
                    </span>
                  </div>
                  <span className="shrink-0 font-bold text-terracotta">
                    {formatPKR(d.amount_pkr, { lang })}
                  </span>
                </Link>
              </li>
            ))}

            {staleConfirms.map((sc) => (
              <li key={`conf-${sc.id}`}>
                <Link
                  href={`/shop/customers/${sc.customer_id}`}
                  className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-gold/50 bg-gold/15 px-3 py-2 text-xs hover:bg-gold/25"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
                    <span className="truncate font-semibold text-text">
                      {sc.customer_name} ·{" "}
                      {lang === "ur"
                        ? "2 دن سے تصدیق باقی"
                        : "Unanswered confirmation (>2d)"}
                    </span>
                  </div>
                  <span className="shrink-0 font-bold text-text">
                    {formatPKR(sc.amount_pkr, { lang })}
                  </span>
                </Link>
              </li>
            ))}

            {brokenPromises.slice(0, 4).map((p) => (
              <li key={`prom-${p.id}`}>
                <Link
                  href={`/shop/customers/${p.customer_id}`}
                  className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-border bg-cream/70 px-3 py-2 text-xs hover:bg-mint/40"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-terracotta" aria-hidden="true" />
                    <span className="truncate font-semibold text-text">
                      {p.customer_name} ·{" "}
                      {lang === "ur" ? "وعدہ گزر گیا" : "Broken promise"} (
                      {formatDateDisplay(p.promised_date, lang)})
                    </span>
                  </div>
                  <span className="shrink-0 font-bold text-terracotta">
                    {formatPKR(
                      Math.max(0, p.promised_amount_pkr - (p.paid_pkr ?? 0)),
                      { lang }
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recent Activity */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-text">
            {t(lang, "recentActivity")}
          </h2>
          <Link
            href="/shop/customers"
            className="text-xs font-semibold text-ink underline"
          >
            {t(lang, "customersTitle")}
          </Link>
        </div>

        {recentEntries.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface p-6 text-center text-sm text-muted">
            {t(lang, "noEntriesYet")}
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {recentEntries.map((entry) => {
              const isCredit = entry.type === "credit";
              const isVoid = entry.status === "void";
              return (
                <li key={entry.id}>
                  <Link
                    href={`/shop/customers/${entry.customer_id}`}
                    className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 transition hover:bg-cream/60"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          isVoid
                            ? "bg-cream text-muted"
                            : isCredit
                              ? "bg-terracotta/12 text-terracotta"
                              : "bg-mint text-ink"
                        }`}
                      >
                        {isCredit ? (
                          <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft className="h-5 w-5" aria-hidden="true" />
                        )}
                      </span>

                      <div className="min-w-0 text-start">
                        <div className="truncate text-sm font-semibold text-text">
                          {entry.customer_name}
                        </div>
                        <div className="truncate text-xs text-muted">
                          {entry.note || (isCredit ? "Credit" : "Payment")} ·{" "}
                          {formatDateDisplay(entry.occurred_on, lang)}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`font-display text-sm font-bold ${
                          isVoid
                            ? "text-muted line-through"
                            : isCredit
                              ? "text-terracotta"
                              : "text-ink"
                        }`}
                      >
                        {isCredit ? "+" : "-"}
                        {formatPKR(entry.amount_pkr, { lang })}
                      </span>
                      {entry.status === "confirmed" && (
                        <StatusChip variant="confirmed" label={t(lang, "confirmed")} />
                      )}
                      {entry.status === "disputed" && (
                        <StatusChip variant="disputed" label={t(lang, "disputed")} />
                      )}
                      {entry.status === "void" && (
                        <StatusChip variant="void" label={t(lang, "voided")} />
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
