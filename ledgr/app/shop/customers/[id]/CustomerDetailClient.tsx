"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Ban,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Link2,
  MessageSquare,
  Phone,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { formatPKR, type BalanceSummary } from "@/lib/balance";
import type { AgingSummary } from "@/lib/aging";
import type { DerivedPromiseState } from "@/lib/promises";
import type { CustomerAdvisorScore } from "@/lib/scoring";
import type { ReminderLanguage } from "@/lib/whatsapp";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import type { ReminderTone } from "@/lib/reminders";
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
  created_at: string;
  confirmation_status: string | null;
  confirmation_sent_at: string | null;
  confirmation_responded_at: string | null;
  confirmation_note: string | null;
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
  advisor: CustomerAdvisorScore;
  advisorSummary: string;
  defaultReminderLanguage: ReminderLanguage;
  entries: EntryItem[];
  promises: PromiseItem[];
  today: string;
  lang: UiLanguage;
}

function shortTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function CustomerDetailClient({
  customer,
  balance,
  aging,
  advisor,
  advisorSummary,
  defaultReminderLanguage,
  entries,
  promises,
  today,
  lang,
}: CustomerDetailClientProps) {
  const router = useRouter();
  const { showToast } = useToast();

  // Add credit / payment modal
  const [modalType, setModalType] = useState<"credit" | "payment" | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [occurredOn, setOccurredOn] = useState(today);
  const [promisedDate, setPromisedDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // In-app Void confirm modal (replaces window.confirm for mobile & headless reliability)
  const [pendingVoidId, setPendingVoidId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);

  // F3 Confirmation Link state
  const [creatingLinkId, setCreatingLinkId] = useState<string | null>(null);
  const [confirmLinkModal, setConfirmLinkModal] = useState<{
    url: string;
    whatsappUrl: string;
    expiresAt: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // F5 Tone-aware Reminder state
  const [showReminder, setShowReminder] = useState(false);
  const [remTone, setRemTone] = useState<ReminderTone>("soft");
  const [remLang, setRemLang] = useState<ReminderLanguage>(
    defaultReminderLanguage
  );
  const [draftingRem, setDraftingRem] = useState(false);
  const [remText, setRemText] = useState("");
  const [remAlt, setRemAlt] = useState("");
  const [remNote, setRemNote] = useState("");
  const [remRecentWarn, setRemRecentWarn] = useState(false);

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

  async function confirmVoid() {
    if (!pendingVoidId || voidingId) return;
    const idToVoid = pendingVoidId;
    setVoidingId(idToVoid);
    try {
      const res = await fetch(`/api/entries/${idToVoid}/void`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not void entry", "error");
        return;
      }
      setPendingVoidId(null);
      showToast("Entry voided and balance updated.", "success");
      router.refresh();
    } finally {
      setVoidingId(null);
    }
  }

  async function handleCreateConfirmationLink(entryId: string) {
    if (creatingLinkId) return;
    setCreatingLinkId(entryId);
    try {
      const res = await fetch("/api/confirm/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not create confirmation link", "error");
        return;
      }
      setConfirmLinkModal({
        url: data.url,
        whatsappUrl: data.whatsappUrl,
        expiresAt: data.expiresAt,
      });
      setCopiedLink(false);
      router.refresh();
    } finally {
      setCreatingLinkId(null);
    }
  }

  async function handleDraftReminder() {
    if (draftingRem) return;
    setDraftingRem(true);
    try {
      const res = await fetch("/api/reminders/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: customer.id,
          tone: remTone,
          language: remLang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not draft reminder", "error");
        return;
      }
      setRemText(data.message ?? "");
      setRemAlt(data.alt_message ?? "");
      setRemNote(data.shopkeeper_note ?? "");
      setRemRecentWarn(Boolean(data.remindedRecently));
    } finally {
      setDraftingRem(false);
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

  const bandStyles =
    advisor.band === "green"
      ? "border-ink/30 bg-mint text-ink"
      : advisor.band === "red"
        ? "border-terracotta/40 bg-terracotta/12 text-terracotta"
        : "border-gold/60 bg-gold/20 text-text";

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

        {balance.balancePkr > 0 && (
          <button
            type="button"
            onClick={() => setShowReminder((v) => !v)}
            className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-ink/25 bg-mint/50 px-4 text-sm font-semibold text-ink hover:bg-mint"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            <span>
              {lang === "ur" ? "یاددہانی میسج بنائیں" : "Draft Tone-Aware Reminder"}
            </span>
          </button>
        )}
      </section>

      {/* F5 Tone-Aware Reminder Drawer */}
      {showReminder && balance.balancePkr > 0 && (
        <section className="rounded-3xl border border-ink/30 bg-surface p-5 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-text">
              {lang === "ur" ? "ادائیگی کی یاددہانی" : "Tone-Aware Reminder"}
            </h2>
            <button
              type="button"
              onClick={() => setShowReminder(false)}
              className="text-xs font-semibold text-muted underline"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(["soft", "neutral", "firm"] as ReminderTone[]).map((toneOpt) => (
              <button
                key={toneOpt}
                type="button"
                onClick={() => setRemTone(toneOpt)}
                className={`min-h-11 rounded-xl border text-xs font-semibold capitalize ${
                  remTone === toneOpt
                    ? "border-ink bg-ink text-white"
                    : "border-border bg-cream text-text"
                }`}
              >
                {toneOpt}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <select
              value={remLang}
              onChange={(e) => setRemLang(e.target.value as ReminderLanguage)}
              aria-label="Reminder language"
              className="min-h-12 flex-1 rounded-xl border border-border bg-cream/60 px-3 text-sm text-text"
            >
              <option value="roman-ur">Roman Urdu</option>
              <option value="ur">اردو (Urdu Script)</option>
              <option value="en">English</option>
            </select>

            <button
              type="button"
              onClick={handleDraftReminder}
              disabled={draftingRem}
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-700 disabled:opacity-60"
            >
              {draftingRem ? "Drafting..." : "Generate"}
            </button>
          </div>

          {remRecentWarn && (
            <div className="flex items-center gap-2 rounded-xl border border-gold/60 bg-gold/20 p-2.5 text-xs font-semibold text-text">
              <AlertTriangle className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
              <span>
                Reminder already sent to this customer within the last 3 days.
              </span>
            </div>
          )}

          {remText && (
            <div className="space-y-2.5">
              <textarea
                rows={4}
                maxLength={280}
                value={remText}
                onChange={(e) => setRemText(e.target.value)}
                className="w-full rounded-xl border border-border bg-cream/60 p-3 text-sm text-text"
              />
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span>{remNote}</span>
                <span>{remText.length}/280</span>
              </div>

              {remAlt && (
                <button
                  type="button"
                  onClick={() => {
                    const prev = remText;
                    setRemText(remAlt);
                    setRemAlt(prev);
                  }}
                  className="text-xs font-semibold text-ink underline"
                >
                  Use alternate phrasing
                </button>
              )}

              <a
                href={buildWhatsAppUrl({ phone: customer.phone, text: remText })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 text-sm font-semibold text-white hover:bg-ink-700"
              >
                <ExternalLink className="h-4 w-4 text-gold" aria-hidden="true" />
                <span>Open in WhatsApp</span>
              </a>
            </div>
          )}
        </section>
      )}

      {/* F2 Counter Advisor ("Should I give udhaar?") */}
      <section className="rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-ink" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-text">
              {lang === "ur" ? "کیا ادھار دینا چاہیے؟" : "Should I give udhaar?"}
            </h2>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold uppercase ${bandStyles}`}
          >
            {advisor.band} · {advisor.score}/100
          </span>
        </div>

        <p className="mt-2 text-sm text-text">{advisorSummary}</p>

        <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-cream/80 p-3">
            <div className="text-muted">Suggested limit</div>
            <div className="mt-0.5 font-display text-base font-bold text-text">
              {formatPKR(advisor.limit_total, { lang })}
            </div>
          </div>
          <div className="rounded-xl bg-cream/80 p-3">
            <div className="text-muted">Remaining room</div>
            <div className="mt-0.5 font-display text-base font-bold text-ink">
              {formatPKR(advisor.remaining_credit, { lang })}
            </div>
          </div>
        </div>

        {advisor.factors.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs text-muted">
            {advisor.factors.map((f) => (
              <li key={f.key} className="flex items-start justify-between gap-2">
                <span>
                  <strong className="text-text">{f.label}:</strong> {f.detail}
                </span>
                {f.penalty > 0 && (
                  <span className="shrink-0 font-semibold text-terracotta">
                    -{f.penalty}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        <p className="mt-3 border-t border-border pt-2.5 text-[11px] text-muted">
          Fairness note: calculated strictly from this shop&apos;s own ledger
          records and never shared outside your shop. Always advisory — you
          decide.
        </p>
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
              const createdLabel = shortTimestamp(entry.created_at);
              const sentLabel = shortTimestamp(entry.confirmation_sent_at);
              const respondedLabel = shortTimestamp(
                entry.confirmation_responded_at
              );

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

                        {/* Evidence timestamps line */}
                        <div className="mt-2 text-[11px] text-muted">
                          {createdLabel && <span>Created {createdLabel}</span>}
                          {sentLabel && <span> · Sent {sentLabel}</span>}
                          {respondedLabel && (
                            <span> · Responded {respondedLabel}</span>
                          )}
                        </div>

                        {/* Customer dispute note rendered strictly as plain text */}
                        {entry.confirmation_note && (
                          <p className="mt-1.5 rounded-lg border border-terracotta/25 bg-terracotta/8 px-2.5 py-1.5 text-xs text-text">
                            Customer note: {entry.confirmation_note}
                          </p>
                        )}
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

                      {entry.status === "recorded" && (
                        <button
                          type="button"
                          onClick={() => handleCreateConfirmationLink(entry.id)}
                          disabled={creatingLinkId === entry.id}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-ink/25 bg-mint/50 px-2.5 text-xs font-semibold text-ink hover:bg-mint disabled:opacity-50"
                        >
                          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {entry.confirmation_status === "pending"
                              ? "Resend link"
                              : "Confirm link"}
                          </span>
                        </button>
                      )}

                      {!isVoid && (
                        <button
                          type="button"
                          onClick={() => setPendingVoidId(entry.id)}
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

      {/* Confirmation Link Share Modal */}
      {confirmLinkModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Customer confirmation link"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
        >
          <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-text">
                Customer Confirmation Link
              </h2>
              <button
                type="button"
                onClick={() => setConfirmLinkModal(null)}
                aria-label="Close"
                className="flex h-12 w-12 items-center justify-center rounded-xl text-muted hover:bg-cream"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-muted">
              Send this link to {customer.name}. Any older link for this entry
              has been invalidated. Expires in 7 days.
            </p>
            <div className="rounded-xl border border-border bg-cream p-3 text-xs break-all text-text">
              {confirmLinkModal.url}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(confirmLinkModal.url);
                  setCopiedLink(true);
                }}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-text"
              >
                {copiedLink ? (
                  <Check className="h-4 w-4 text-ink" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>{copiedLink ? "Copied" : "Copy Link"}</span>
              </button>
              <a
                href={confirmLinkModal.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-700"
              >
                <ExternalLink className="h-4 w-4 text-gold" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* In-App Void Confirm Modal */}
      {pendingVoidId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm void entry"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
        >
          <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-5 shadow-xl space-y-4">
            <h2 className="font-display text-lg font-bold text-text">
              Void this entry?
            </h2>
            <p className="text-sm text-muted">
              It will be removed from the balance, expire any pending
              confirmation link, and stay visible in audit history.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingVoidId(null)}
                className="min-h-12 flex-1 rounded-xl border border-border bg-surface text-sm font-semibold text-text"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmVoid}
                disabled={Boolean(voidingId)}
                className="min-h-12 flex-1 rounded-xl bg-terracotta text-sm font-semibold text-white disabled:opacity-60"
              >
                {voidingId ? "Voiding..." : "Yes, Void"}
              </button>
            </div>
          </div>
        </div>
      )}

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
