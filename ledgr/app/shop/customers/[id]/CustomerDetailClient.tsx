"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Ban,
  Calendar,
  Phone,
  ShieldAlert,
  X,
} from "lucide-react";
import { formatPKR, type BalanceSummary } from "@/lib/balance";
import type { AgingSummary } from "@/lib/aging";
import type { DerivedPromiseState } from "@/lib/promises";
import { formatDateDisplay } from "@/lib/dates";
import { formatPhoneDisplay } from "@/lib/phone";
import { t, type UiLanguage } from "@/lib/i18n";
import { StatusChip } from "@/components/StatusChip";
import { useToast } from "@/components/ToastProvider";

interface EntryItem {
  id: string;
  type: "credit" | "payment";
  amount_pkr: number;
  note: string;
  occurred_on: string;
  source: string;
  status: "recorded" | "confirmed" | "disputed" | "void";
  confirmation_status: string | null;
}

interface PromiseItem {
  id: string;
  promised_date: string;
  promised_amount_pkr: number;
  allocated_pkr: number;
  remaining_pkr: number;
  display_state: DerivedPromiseState;
}

interface CustomerDetailClientProps {
  customer: {
    id: string;
    name: string;
    aliases: string[];
    phone: string | null;
    relationship: "new" | "regular" | "family";
    notes: string;
  };
  balance: BalanceSummary;
  aging: AgingSummary;
  entries: EntryItem[];
  promises: PromiseItem[];
  today: string;
  lang: UiLanguage;
}

export function CustomerDetailClient({
  customer,
  balance,
  aging,
  entries,
  promises,
  today,
  lang,
}: CustomerDetailClientProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [modalType, setModalType] = useState<"credit" | "payment" | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [occurredOn, setOccurredOn] = useState(today);
  const [promisedDate, setPromisedDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [voidingId, setVoidingId] = useState<string | null>(null);

  async function handleAddEntry(e: FormEvent) {
    e.preventDefault();
    if (!modalType || submitting) return;

    const parsedAmount = Number.parseInt(amount, 10);
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      showToast("Enter a whole PKR amount greater than 0", "error");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: customer.id,
          type: modalType,
          amountPkr: parsedAmount,
          note: note.trim(),
          occurredOn,
          promisedDate:
            modalType === "credit" && promisedDate ? promisedDate : null,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not save entry", "error");
        return;
      }

      showToast(
        modalType === "credit" ? "Credit recorded!" : "Payment recorded!",
        "success"
      );
      setModalType(null);
      setAmount("");
      setNote("");
      setPromisedDate("");
      setOccurredOn(today);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVoid(entryId: string) {
    if (voidingId) return;
    const confirmed = window.confirm(
      "Void this entry? It will be removed from the balance but kept in the audit history."
    );
    if (!confirmed) return;

    setVoidingId(entryId);
    try {
      const res = await fetch(`/api/entries/${entryId}/void`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not void entry", "error");
        return;
      }
      showToast("Entry voided and balance updated.", "success");
      router.refresh();
    } finally {
      setVoidingId(null);
    }
  }

  function promiseLabel(state: DerivedPromiseState): string {
    switch (state) {
      case "broken":
        return t(lang, "promiseBroken");
      case "partial":
        return t(lang, "promisePartial");
      case "kept_on_time":
        return t(lang, "promiseKeptOnTime");
      case "kept_late":
        return t(lang, "promiseKeptLate");
      case "void":
        return t(lang, "voided");
      default:
        return t(lang, "promiseOpen");
    }
  }

  const activePromises = promises.filter((p) => p.display_state !== "void");

  return (
    <div className="space-y-5">
      <Link
        href="/shop/customers"
        className="inline-flex min-h-12 items-center gap-1.5 text-sm font-semibold text-ink hover:underline"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        <span>{t(lang, "backToCustomers")}</span>
      </Link>

      {/* Customer Summary Card */}
      <section className="rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 text-start">
            <h1 className="truncate font-display text-2xl font-bold text-text">
              {customer.name}
            </h1>
            {customer.phone && (
              <div
                className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted"
                dir="ltr"
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{formatPhoneDisplay(customer.phone)}</span>
              </div>
            )}
            {customer.notes && (
              <p className="mt-2 text-xs text-muted">{customer.notes}</p>
            )}
          </div>

          <div className="text-end shrink-0">
            <div
              className={`font-display text-2xl font-bold ${
                balance.balancePkr > 0
                  ? "text-terracotta"
                  : balance.balancePkr === 0
                    ? "text-muted"
                    : "text-ink"
              }`}
            >
              {formatPKR(balance.balancePkr, { lang })}
            </div>
            <div className="text-xs font-medium text-muted">
              {balance.balancePkr > 0
                ? t(lang, "balanceOwed")
                : balance.balancePkr === 0
                  ? t(lang, "balanceSettled")
                  : t(lang, "balanceAdvance")}
            </div>
            {aging.oldestUnpaidDays !== null && aging.oldestUnpaidDays > 0 && (
              <div className="mt-1 text-[11px] font-medium text-muted">
                Oldest unpaid: {aging.oldestUnpaidDays}d
              </div>
            )}
          </div>
        </div>

        {balance.hasDisputed && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-terracotta/30 bg-terracotta/10 px-3 py-2 text-xs font-semibold text-terracotta">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {balance.disputedCount} disputed{" "}
              {balance.disputedCount === 1 ? "entry" : "entries"} (included in
              balance, flagged for review)
            </span>
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setModalType("credit")}
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-terracotta px-4 text-sm font-semibold text-white transition hover:opacity-90"
          >
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            <span>{t(lang, "addCredit")}</span>
          </button>

          <button
            type="button"
            onClick={() => setModalType("payment")}
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-ink px-4 text-sm font-semibold text-white transition hover:bg-ink-700"
          >
            <ArrowDownLeft className="h-4 w-4 text-gold" aria-hidden="true" />
            <span>{t(lang, "addPayment")}</span>
          </button>
        </div>
      </section>

      {/* Promises Section */}
      {activePromises.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="font-display text-base font-bold text-text">
            Promises ({activePromises.length})
          </h2>
          <ul className="space-y-2">
            {activePromises.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3"
              >
                <div className="min-w-0 text-start">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-text">
                    <Calendar className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    <span>{formatDateDisplay(p.promised_date, lang)}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    Promised {formatPKR(p.promised_amount_pkr, { lang })}
                    {p.remaining_pkr > 0 && p.allocated_pkr > 0
                      ? ` · ${formatPKR(p.remaining_pkr, { lang })} left`
                      : ""}
                  </div>
                </div>
                <StatusChip
                  variant={p.display_state}
                  label={promiseLabel(p.display_state)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Timeline */}
      <section className="space-y-2.5">
        <h2 className="font-display text-base font-bold text-text">
          Timeline ({entries.length})
        </h2>

        {entries.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface p-6 text-center text-sm text-muted">
            {t(lang, "noEntriesYet")}
          </div>
        ) : (
          <ul className="space-y-2.5">
            {entries.map((entry) => {
              const isCredit = entry.type === "credit";
              const isVoid = entry.status === "void";

              return (
                <li
                  key={entry.id}
                  className={`rounded-2xl border border-border bg-surface p-4 ${
                    isVoid ? "opacity-65" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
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
                        <div className="text-sm font-semibold text-text">
                          {entry.note || (isCredit ? "Credit" : "Payment")}
                        </div>
                        <div className="mt-0.5 text-xs text-muted">
                          {formatDateDisplay(entry.occurred_on, lang)} ·{" "}
                          {entry.source}
                        </div>

                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <StatusChip
                            variant={entry.status}
                            label={t(
                              lang,
                              entry.status === "void"
                                ? "voided"
                                : entry.status
                            )}
                          />
                          {entry.confirmation_status === "pending" && !isVoid && (
                            <StatusChip
                              variant="pending"
                              label={t(lang, "pendingConfirm")}
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <span
                        className={`font-display text-base font-bold ${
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

                      {!isVoid && (
                        <button
                          type="button"
                          onClick={() => handleVoid(entry.id)}
                          disabled={voidingId === entry.id}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-medium text-muted hover:border-terracotta/40 hover:text-terracotta disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t(lang, "voidEntry")}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Add Credit / Payment Modal */}
      {modalType && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            modalType === "credit" ? t(lang, "addCredit") : t(lang, "addPayment")
          }
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
        >
          <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-text">
                {modalType === "credit"
                  ? t(lang, "addCredit")
                  : t(lang, "addPayment")}
              </h2>
              <button
                type="button"
                onClick={() => setModalType(null)}
                aria-label="Close"
                className="flex h-12 w-12 items-center justify-center rounded-xl text-muted hover:bg-cream"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddEntry} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-text">
                  {t(lang, "amountLabel")} *
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 1500"
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-lg font-bold text-text outline-none focus:border-ink"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-text">
                  {t(lang, "noteLabel")}
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    modalType === "credit"
                      ? "e.g. Atta 10kg, cooking oil"
                      : "e.g. Cash at counter"
                  }
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-text">
                  {t(lang, "dateLabel")}
                </label>
                <input
                  type="date"
                  required
                  value={occurredOn}
                  onChange={(e) => setOccurredOn(e.target.value)}
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
                />
              </div>

              {modalType === "credit" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-text">
                    {t(lang, "promiseDateLabel")}
                  </label>
                  <input
                    type="date"
                    value={promisedDate}
                    onChange={(e) => setPromisedDate(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`mt-2 inline-flex min-h-12 w-full items-center justify-center rounded-2xl px-5 text-base font-semibold text-white disabled:opacity-60 ${
                  modalType === "credit"
                    ? "bg-terracotta hover:opacity-90"
                    : "bg-ink hover:bg-ink-700"
                }`}
              >
                {submitting
                  ? "Saving..."
                  : modalType === "credit"
                    ? t(lang, "addCredit")
                    : t(lang, "addPayment")}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
