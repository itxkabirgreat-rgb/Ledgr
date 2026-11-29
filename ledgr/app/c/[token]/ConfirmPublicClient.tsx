"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Languages,
  ShieldAlert,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { formatPKR } from "@/lib/balance";

interface ConfirmPublicClientProps {
  token: string;
  shopName: string;
  occurredOn: string;
  type: "credit" | "payment";
  amountPkr: number;
  items: { name: string; qty: number | null; unit: string | null }[];
  note: string;
  initialStatus: "pending" | "confirmed" | "disputed";
  initialCustomerNote: string | null;
}

export function ConfirmPublicClient({
  token,
  shopName,
  occurredOn,
  type,
  amountPkr,
  items,
  note,
  initialStatus,
  initialCustomerNote,
}: ConfirmPublicClientProps) {
  const [lang, setLang] = useState<"en" | "ur">("en");
  const [status, setStatus] = useState<"pending" | "confirmed" | "disputed">(
    initialStatus
  );
  const [savedNote, setSavedNote] = useState<string | null>(initialCustomerNote);
  const [showDisputeBox, setShowDisputeBox] = useState(false);
  const [disputeNote, setDisputeNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isUr = lang === "ur";

  async function submitResponse(response: "confirmed" | "disputed") {
    if (submitting || status !== "pending") return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch(`/api/confirm/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          response,
          note:
            response === "disputed" && disputeNote.trim()
              ? disputeNote.trim().slice(0, 200)
              : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not record your response.");
        return;
      }

      setStatus(response);
      if (response === "disputed" && disputeNote.trim()) {
        setSavedNote(disputeNote.trim().slice(0, 200));
      }
      setShowDisputeBox(false);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      dir={isUr ? "rtl" : "ltr"}
      className="flex min-h-screen flex-col items-center justify-center bg-cream px-4 py-8 text-text"
    >
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <Logo variant="full" size={38} />
          <button
            type="button"
            onClick={() => setLang((l) => (l === "en" ? "ur" : "en"))}
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-semibold text-text"
          >
            <Languages className="h-4 w-4 text-ink" aria-hidden="true" />
            <span className={isUr ? undefined : "font-urdu"}>
              {isUr ? "EN" : "اردو"}
            </span>
          </button>
        </div>

        <main className="rounded-3xl border border-border bg-surface p-6 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">
            {isUr ? "دکان کا اندراج" : "Entry from"}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-text">
            {shopName}
          </h1>

          <div className="mt-5 rounded-2xl border border-border bg-cream/70 p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted">
              <span>
                {type === "credit"
                  ? isUr
                    ? "ادھار (Credit)"
                    : "Credit (Udhaar)"
                  : isUr
                    ? "وصولی (Payment)"
                    : "Payment (Wasooli)"}
              </span>
              <span>{occurredOn}</span>
            </div>

            <div
              className={`mt-2 font-display text-3xl font-bold ${
                type === "credit" ? "text-terracotta" : "text-ink"
              }`}
            >
              {formatPKR(amountPkr, { lang })}
            </div>

            {items.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-border pt-2.5 text-sm text-text">
                {items.map((it, idx) => (
                  <li key={idx}>
                    {[it.qty, it.unit, it.name].filter(Boolean).join(" ")}
                  </li>
                ))}
              </ul>
            )}

            {note && (
              <p className="mt-2.5 border-t border-border pt-2 text-sm text-muted">
                {note}
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2 rounded-xl border border-terracotta/30 bg-terracotta/10 p-3 text-xs font-semibold text-terracotta"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Read-only view after response */}
          {status === "confirmed" && (
            <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-ink/30 bg-mint p-4 text-sm font-semibold text-ink">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                {isUr
                  ? "شکریہ! آپ نے اس اندراج کی تصدیق کر دی ہے۔"
                  : "Thank you! You confirmed this entry is correct."}
              </div>
            </div>
          )}

          {status === "disputed" && (
            <div className="mt-5 space-y-2 rounded-2xl border border-terracotta/30 bg-terracotta/10 p-4 text-sm text-terracotta">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  {isUr
                    ? "آپ کا اعتراض درج کر لیا گیا ہے۔ دکاندار اس کا جائزہ لیں گے۔"
                    : "You flagged this entry as incorrect. The shopkeeper has been notified."}
                </span>
              </div>
              {savedNote && (
                <p className="rounded-lg bg-surface p-2.5 text-xs text-text">
                  {savedNote}
                </p>
              )}
            </div>
          )}

          {/* Action buttons while pending */}
          {status === "pending" && (
            <div className="mt-5 space-y-3">
              <button
                type="button"
                onClick={() => submitResponse("confirmed")}
                disabled={submitting}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 text-base font-semibold text-white hover:bg-ink-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-5 w-5 text-gold" aria-hidden="true" />
                <span>
                  {isUr ? "جی ہاں، یہ درست ہے" : "Yes, this is correct"}
                </span>
              </button>

              {!showDisputeBox ? (
                <button
                  type="button"
                  onClick={() => setShowDisputeBox(true)}
                  disabled={submitting}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-terracotta/40 bg-surface px-5 text-base font-semibold text-terracotta hover:bg-terracotta/10 disabled:opacity-60"
                >
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                  <span>{isUr ? "یہ غلط ہے" : "This is wrong"}</span>
                </button>
              ) : (
                <div className="space-y-2.5 rounded-2xl border border-terracotta/30 bg-terracotta/5 p-3.5">
                  <label
                    htmlFor="dispute-note"
                    className="block text-xs font-semibold text-text"
                  >
                    {isUr
                      ? "وضاحت (اختیاری، زیادہ سے زیادہ 200 حروف)"
                      : "Optional note (max 200 characters)"}
                  </label>
                  <textarea
                    id="dispute-note"
                    rows={3}
                    maxLength={200}
                    value={disputeNote}
                    onChange={(e) => setDisputeNote(e.target.value)}
                    placeholder={
                      isUr
                        ? "مثلاً: رقم 1000 تھی، 1500 نہیں"
                        : "e.g. Amount was Rs 1,000, not Rs 1,500"
                    }
                    className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-text outline-none focus:border-terracotta"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => submitResponse("disputed")}
                      disabled={submitting}
                      className="inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-terracotta px-4 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {isUr ? "اعتراض بھیجیں" : "Submit Dispute"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDisputeBox(false)}
                      disabled={submitting}
                      className="inline-flex min-h-12 items-center justify-center rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-muted"
                    >
                      {isUr ? "منسوخ" : "Cancel"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
