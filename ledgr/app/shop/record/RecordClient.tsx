"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  Keyboard,
  Link2,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  UserPlus,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { useToast } from "@/components/ToastProvider";
import {
  AudioRecorderError,
  startAudioRecording,
  type RecorderSession,
} from "@/lib/audioRecorder";
import { formatPKR } from "@/lib/balance";
import { MAX_AUDIO_SECONDS } from "@/lib/wav";
import type { UiLanguage } from "@/lib/i18n";
import type {
  KnownCustomerForVoice,
  ProcessedParse,
} from "@/lib/voice/process";

interface RecordClientProps {
  initialCustomers: KnownCustomerForVoice[];
  today: string;
  lang: UiLanguage;
}

const SAMPLE_CHIPS: { label: string; text: string }[] = [
  {
    label: "Urdu credit",
    text: "عمران شیخ کو دو کلو چینی اور تیل بارہ سو روپے ادھار لکھ دو",
  },
  {
    label: "Credit + promise",
    text: "Tariq ko do kilo cheeni aur dahi, pandrah sau likh do, kal tak de dega",
  },
  {
    label: "Payment",
    text: "Bilal ne paanch sau de diye",
  },
  {
    label: "Payment + remainder",
    text: "Rashid ne hazaar jama karwaye, baaki jumma tak de dega",
  },
  {
    label: "Ambiguous name",
    text: "Ali ko teen sau ka atta likh do",
  },
  {
    label: "Missing amount",
    text: "Nadeem ko cheeni aur chai patti likh do",
  },
];

interface UndoState {
  entryId: string;
  customerId: string;
  customerName: string;
  newBalancePkr: number;
  secondsLeft: number;
  confirmUrl?: string;
  confirmWhatsappUrl?: string;
}

interface InlineAdvisor {
  band: "new" | "green" | "amber" | "red";
  score: number;
  remaining_credit: number;
  warn: boolean;
  explanation: string;
}

export function RecordClient({
  initialCustomers,
  today,
  lang,
}: RecordClientProps) {
  const router = useRouter();
  const { showToast, announce } = useToast();

  const [customers, setCustomers] = useState<KnownCustomerForVoice[]>(initialCustomers);
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [bars, setBars] = useState<number[]>([0.2, 0.3, 0.25, 0.35, 0.2, 0.3, 0.25]);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [typedText, setTypedText] = useState("");
  const [lastSource, setLastSource] = useState<"voice" | "text">("voice");

  const [processed, setProcessed] = useState<ProcessedParse | null>(null);
  const [clientRequestId, setClientRequestId] = useState<string>("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [entryType, setEntryType] = useState<"credit" | "payment">("credit");
  const [amountInput, setAmountInput] = useState<string>("");
  const [occurredOn, setOccurredOn] = useState<string>(today);
  const [promisedDate, setPromisedDate] = useState<string>("");
  const [includeRemainderPromise, setIncludeRemainderPromise] = useState<boolean>(false);
  const [noteInput, setNoteInput] = useState<string>("");
  const [saving, setSaving] = useState(false);

  // Phase 3 inline Counter Advisor chip (never blocks saving)
  const [advisorChip, setAdvisorChip] = useState<InlineAdvisor | null>(null);

  // Inline create new customer
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [savingNewCust, setSavingNewCust] = useState(false);

  // 8-second Undo + optional confirmation link state
  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [creatingConfirm, setCreatingConfirm] = useState(false);

  const recorderRef = useRef<RecorderSession | null>(null);
  const waveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
      if (waveIntervalRef.current) clearInterval(waveIntervalRef.current);
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, []);

  useEffect(() => {
    if (!undoState || undoState.confirmUrl) return;
    if (undoState.secondsLeft <= 0) {
      setUndoState(null);
      return;
    }
    const id = setTimeout(() => {
      setUndoState((prev) =>
        prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null
      );
    }, 1000);
    return () => clearTimeout(id);
  }, [undoState]);

  const parsedAmount = Number.parseInt(amountInput, 10);
  const amountValid =
    Number.isInteger(parsedAmount) &&
    parsedAmount >= 1 &&
    parsedAmount <= 1_000_000;

  // Fetch inline Counter Advisor chip for credit entries (advisory only — never blocks Save)
  useEffect(() => {
    if (!processed || entryType !== "credit" || !selectedCustomerId) {
      setAdvisorChip(null);
      return;
    }
    let cancelled = false;
    const amt = amountValid ? parsedAmount : 0;
    fetch(`/api/advisor/${selectedCustomerId}?amount=${amt}&fast=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setAdvisorChip({
            band: data.band,
            score: data.score,
            remaining_credit: data.remaining_credit,
            warn: Boolean(data.warn),
            explanation: data.explanation,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [processed, entryType, selectedCustomerId, amountValid, parsedAmount]);

  function stopMeters() {
    if (waveIntervalRef.current) {
      clearInterval(waveIntervalRef.current);
      waveIntervalRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }

  function hydrateConfirmCard(data: ProcessedParse, source: "voice" | "text") {
    setProcessed(data);
    setLastSource(source);
    setClientRequestId(
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`
    );

    setSelectedCustomerId(data.customerMatch.matchedCustomer?.id ?? "");
    setEntryType(data.parse.intent === "add_payment" ? "payment" : "credit");
    setAmountInput(
      data.parse.amount_pkr !== null ? String(data.parse.amount_pkr) : ""
    );
    setOccurredOn(data.resolvedOccurredOn.iso || today);

    const pDate = data.resolvedPromiseDate?.iso ?? "";
    setPromisedDate(pDate);
    setIncludeRemainderPromise(
      data.parse.intent === "add_payment" && Boolean(pDate)
    );

    const itemSummary = data.parse.items
      .map((it) => [it.qty, it.unit, it.name].filter(Boolean).join(" "))
      .join(", ");
    setNoteInput(data.parse.note || itemSummary || "");

    if (data.customerMatch.status === "none" && data.parse.customer_name) {
      setNewCustName(data.parse.customer_name);
    } else {
      setNewCustName("");
    }
    setCreatingCustomer(false);
  }

  async function submitToParseApi(payload: { audio_base64?: string; text?: string }) {
    setProcessing(true);
    setErrorMsg(null);
    announce(lang === "ur" ? "آواز سمجھی جا رہی ہے..." : "Processing your entry...");

    try {
      const res = await fetch("/api/voice/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          data.error ??
          "Could not process voice input. Please type the entry below.";
        setErrorMsg(msg);
        announce(msg);
        return;
      }

      hydrateConfirmCard(
        data as ProcessedParse,
        payload.audio_base64 ? "voice" : "text"
      );
      announce("Entry parsed. Please review and confirm before saving.");
    } catch {
      const msg = "Network error while parsing. You can type the entry below.";
      setErrorMsg(msg);
      announce(msg);
    } finally {
      setProcessing(false);
    }
  }

  async function handleToggleRecording() {
    if (processing) return;

    if (recording && recorderRef.current) {
      setRecording(false);
      stopMeters();
      announce("Recording stopped. Processing...");
      try {
        const result = await recorderRef.current.stop();
        recorderRef.current = null;
        await submitToParseApi({ audio_base64: result.wavBase64 });
      } catch (err) {
        recorderRef.current = null;
        const msg =
          err instanceof AudioRecorderError
            ? err.message
            : "Recording failed. Please type the entry below.";
        setErrorMsg(msg);
        announce(msg);
      }
      return;
    }

    setErrorMsg(null);
    setProcessed(null);
    try {
      const session = await startAudioRecording({
        onAutoStop: async (result) => {
          setRecording(false);
          stopMeters();
          recorderRef.current = null;
          announce("25-second limit reached. Processing...");
          await submitToParseApi({ audio_base64: result.wavBase64 });
        },
        onError: (err) => {
          setRecording(false);
          stopMeters();
          recorderRef.current = null;
          setErrorMsg(err.message);
          announce(err.message);
        },
      });

      recorderRef.current = session;
      setRecording(true);
      setElapsedSec(0);
      announce("Recording started. Tap again to stop.");

      timerIntervalRef.current = setInterval(() => {
        setElapsedSec((s) => Math.min(MAX_AUDIO_SECONDS, s + 1));
      }, 1000);

      waveIntervalRef.current = setInterval(() => {
        const amp = session.getAmplitude();
        setBars((prev) => [...prev.slice(1), Math.max(0.15, amp)]);
      }, 120);
    } catch (err) {
      const msg =
        err instanceof AudioRecorderError
          ? err.message
          : "Microphone unavailable. Please use Type instead.";
      setErrorMsg(msg);
      announce(msg);
    }
  }

  async function handleTypedSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = typedText.trim();
    if (!cleaned || processing) return;
    await submitToParseApi({ text: cleaned });
  }

  async function handleCreateInlineCustomer(e: FormEvent) {
    e.preventDefault();
    if (!newCustName.trim() || savingNewCust) return;
    setSavingNewCust(true);
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newCustName.trim(),
          phone: newCustPhone.trim() || null,
          relationship: "new",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not create customer", "error");
        return;
      }
      const created: KnownCustomerForVoice = {
        id: data.customer.id,
        name: data.customer.name,
        aliases: data.customer.aliases ?? [],
        phone: data.customer.phone,
        balancePkr: 0,
      };
      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomerId(created.id);
      setCreatingCustomer(false);
      setNewCustName("");
      setNewCustPhone("");
      showToast(`Created customer ${created.name}`, "success");
    } finally {
      setSavingNewCust(false);
    }
  }

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  const remainingAfterPayment = useMemo(() => {
    if (entryType !== "payment" || !selectedCustomer || !amountValid) return 0;
    const currentBal = selectedCustomer.balancePkr ?? 0;
    return Math.max(0, currentBal - parsedAmount);
  }, [entryType, selectedCustomer, amountValid, parsedAmount]);

  const canSaveNow =
    Boolean(selectedCustomerId) &&
    amountValid &&
    /^\d{4}-\d{2}-\d{2}$/.test(occurredOn) &&
    !saving;

  async function handleConfirmSave(e: FormEvent) {
    e.preventDefault();
    if (!canSaveNow || !processed) return;
    setSaving(true);

    try {
      const promiseToSend =
        entryType === "credit"
          ? promisedDate || null
          : includeRemainderPromise && remainingAfterPayment > 0 && promisedDate
            ? promisedDate
            : null;

      const res = await fetch("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: selectedCustomerId,
          type: entryType,
          amountPkr: parsedAmount,
          note: noteInput.trim(),
          occurredOn,
          promisedDate: promiseToSend,
          clientRequestId,
          source: lastSource,
          items: processed.parse.items,
          rawTranscript: processed.parse.transcript,
          confidence: processed.parse.confidence,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not save entry", "error");
        return;
      }

      const newBalancePkr = Number(data.balancePkr ?? 0);
      const custName = selectedCustomer?.name ?? "Customer";

      setCustomers((prev) =>
        prev.map((c) =>
          c.id === selectedCustomerId ? { ...c, balancePkr: newBalancePkr } : c
        )
      );

      setUndoState({
        entryId: data.entry.id,
        customerId: selectedCustomerId,
        customerName: custName,
        newBalancePkr,
        secondsLeft: 8,
      });

      setProcessed(null);
      setTypedText("");
      showToast(
        `Saved! ${custName}'s new balance: ${formatPKR(newBalancePkr, { lang })}`,
        "success"
      );
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleUndo() {
    if (!undoState || undoing) return;
    setUndoing(true);
    try {
      const res = await fetch(`/api/entries/${undoState.entryId}/void`, {
        method: "POST",
      });
      if (!res.ok) {
        showToast("Could not undo entry.", "error");
        return;
      }
      showToast("Entry undone and promises restored.", "success");
      setUndoState(null);
      router.refresh();
    } finally {
      setUndoing(false);
    }
  }

  async function handleAskCustomerConfirm() {
    if (!undoState || creatingConfirm) return;
    setCreatingConfirm(true);
    try {
      const res = await fetch("/api/confirm/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId: undoState.entryId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not create confirmation link", "error");
        return;
      }
      setUndoState((prev) =>
        prev
          ? {
              ...prev,
              confirmUrl: data.url,
              confirmWhatsappUrl: data.whatsappUrl,
            }
          : null
      );
      showToast("Confirmation link ready!", "success");
    } finally {
      setCreatingConfirm(false);
    }
  }

  const flagged = new Set(processed?.flaggedFields ?? []);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-display text-xl font-bold text-text">
          {lang === "ur" ? "بول کر اندراج کریں" : "Speak Entry"}
        </h1>
        <Logo variant="mark" size={32} recording={recording} />
      </div>

      {/* 8-Second Undo + Optional Confirmation Link Banner */}
      {undoState && (
        <div
          role="status"
          className="space-y-3 rounded-2xl border border-ink/30 bg-mint p-4 text-sm text-ink"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-start">
              <div className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {undoState.customerName}:{" "}
                  {formatPKR(undoState.newBalancePkr, { lang })}
                </span>
              </div>
              <Link
                href={`/shop/customers/${undoState.customerId}`}
                className="mt-0.5 inline-block text-xs font-semibold underline"
              >
                {lang === "ur" ? "کھاتہ دیکھیں" : "View customer ledger"}
              </Link>
            </div>
            <div className="flex items-center gap-2">
              {!undoState.confirmUrl && (
                <button
                  type="button"
                  onClick={handleAskCustomerConfirm}
                  disabled={creatingConfirm}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-ink/30 bg-surface px-3 text-xs font-semibold text-ink hover:bg-cream disabled:opacity-60"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {creatingConfirm
                      ? "Creating..."
                      : "Ask customer to confirm"}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoing}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-semibold text-white hover:bg-ink-700 disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
                <span>
                  {undoing ? "Undoing..." : `Undo (${undoState.secondsLeft}s)`}
                </span>
              </button>
            </div>
          </div>

          {undoState.confirmUrl && undoState.confirmWhatsappUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface p-2.5 text-xs">
              <span className="truncate font-mono text-text">
                {undoState.confirmUrl}
              </span>
              <a
                href={undoState.confirmWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-ink px-3 font-semibold text-white shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5 text-gold" />
                <span>Send on WhatsApp</span>
              </a>
            </div>
          )}
        </div>
      )}

      {/* Voice Recorder Card */}
      <section className="rounded-3xl border border-border bg-surface p-6 text-center shadow-sm">
        <div className="flex flex-col items-center">
          <button
            type="button"
            onClick={handleToggleRecording}
            disabled={processing}
            aria-label={recording ? "Tap to stop recording" : "Tap to start recording"}
            className={`relative flex h-24 w-24 items-center justify-center rounded-full shadow-lg transition focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink disabled:opacity-60 ${
              recording
                ? "bg-terracotta text-white ring-8 ring-terracotta/20"
                : "bg-ink text-white hover:bg-ink-700 ring-8 ring-mint"
            }`}
          >
            {processing ? (
              <Loader2 className="h-10 w-10 animate-spin text-gold" aria-hidden="true" />
            ) : recording ? (
              <Square className="h-8 w-8 fill-white" aria-hidden="true" />
            ) : (
              <Mic className="h-10 w-10 text-gold" aria-hidden="true" />
            )}
            {recording && (
              <span
                aria-hidden="true"
                className="ledgr-dot-recording absolute -top-1 -end-1 h-4 w-4 rounded-full bg-gold ring-2 ring-surface"
              />
            )}
          </button>

          <p className="mt-4 text-sm font-semibold text-text">
            {processing
              ? lang === "ur"
                ? "اندراج سمجھا جا رہا ہے..."
                : "Understanding your sentence..."
              : recording
                ? lang === "ur"
                  ? `ریکارڈنگ جاری ہے — روکنے کے لیے دبائیں (0:${String(elapsedSec).padStart(2, "0")} / 0:${MAX_AUDIO_SECONDS})`
                  : `Recording — tap to stop (0:${String(elapsedSec).padStart(2, "0")} / 0:${MAX_AUDIO_SECONDS})`
                : lang === "ur"
                  ? "بولنے کے لیے دبائیں"
                  : "Tap to start speaking"}
          </p>

          <div
            aria-hidden="true"
            className="mt-3 flex h-8 items-end justify-center gap-1.5"
          >
            {bars.map((val, idx) => (
              <span
                key={idx}
                className={`w-1.5 rounded-full transition-all duration-100 ${
                  recording ? "bg-gold" : "bg-border"
                }`}
                style={{
                  height: `${Math.round(recording ? 8 + val * 24 : 6)}px`,
                }}
              />
            ))}
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-2xl border border-terracotta/30 bg-terracotta/10 p-3 text-start text-xs font-semibold text-terracotta"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Always-visible "Type instead" fallback + 6 Sample Chips */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted">
          <Keyboard className="h-4 w-4 text-ink" aria-hidden="true" />
          <span>{lang === "ur" ? "یا ٹائپ کریں" : "Type instead"}</span>
        </div>

        <form onSubmit={handleTypedSubmit} className="mt-2.5 flex gap-2">
          <input
            type="text"
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            maxLength={500}
            placeholder={
              lang === "ur"
                ? "مثلاً: علی کو پندرہ سو لکھ دو، کل دے دے گا"
                : "e.g. Tariq ko 1500 likh do, kal de dega"
            }
            className="min-h-12 flex-1 rounded-xl border border-border bg-cream/60 px-3.5 text-sm text-text outline-none focus:border-ink"
          />
          <button
            type="submit"
            disabled={processing || !typedText.trim()}
            aria-label="Parse typed entry"
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4 text-gold" aria-hidden="true" />
          </button>
        </form>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SAMPLE_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => {
                setTypedText(chip.text);
                submitToParseApi({ text: chip.text });
              }}
              disabled={processing}
              className="min-h-9 rounded-full border border-border bg-cream px-3 py-1 text-xs font-medium text-text transition hover:border-ink/40 hover:bg-mint/50 disabled:opacity-50"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </section>

      {/* Query Intent Friendly Card */}
      {processed && processed.parse.intent === "query" && (
        <section className="rounded-3xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="font-display text-base font-bold text-text">
            {lang === "ur" ? "سوال سنا گیا" : "Looks like a balance question"}
          </h2>
          <p className="mt-1 text-sm text-muted">
            &ldquo;{processed.parse.transcript}&rdquo;
          </p>
          <p className="mt-2 text-xs text-muted">
            {lang === "ur"
              ? "کسٹمر کا حساب دیکھنے کے لیے گاہکوں کی فہرست کھولیں۔"
              : "Check live customer balances in your Customers list."}
          </p>
          <Link
            href="/shop/customers"
            className="mt-4 inline-flex min-h-12 items-center justify-center rounded-2xl bg-ink px-5 text-sm font-semibold text-white"
          >
            {lang === "ur" ? "گاہک دیکھیں" : "Open Customers"}
          </Link>
        </section>
      )}

      {/* CONFIRM CARD */}
      {processed && processed.parse.intent !== "query" && (
        <section className="rounded-3xl border-2 border-ink/30 bg-surface p-5 shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-text">
                {lang === "ur" ? "تصدیق کریں" : "Review & Confirm"}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                &ldquo;{processed.parse.transcript}&rdquo;
              </p>
            </div>
            <button
              type="button"
              onClick={() => setProcessed(null)}
              className="text-xs font-semibold text-muted underline"
            >
              Discard
            </button>
          </div>

          {processed.parse.clarifying_question && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-gold/60 bg-gold/20 p-3 text-xs font-semibold text-text">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
              <span>{processed.parse.clarifying_question}</span>
            </div>
          )}

          {processed.warnings.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {processed.warnings.map((w, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 rounded-xl border border-gold/60 bg-gold/15 px-3 py-2 text-xs font-medium text-text"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink" aria-hidden="true" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Inline Counter Advisor chip (F2) — warns on large credit, NEVER blocks Save */}
          {entryType === "credit" && advisorChip && (
            <div
              className={`mt-3 flex items-start gap-2 rounded-xl border p-3 text-xs ${
                advisorChip.warn || advisorChip.band === "red"
                  ? "border-terracotta/40 bg-terracotta/10 text-terracotta"
                  : advisorChip.band === "green"
                    ? "border-ink/30 bg-mint/70 text-ink"
                    : "border-gold/60 bg-gold/15 text-text"
              }`}
            >
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-bold uppercase">
                  Advisor ({advisorChip.band} · {advisorChip.score}/100)
                  {advisorChip.warn ? " — Exceeds suggested room" : ""}
                </div>
                <div className="mt-0.5">{advisorChip.explanation}</div>
              </div>
            </div>
          )}

          <form onSubmit={handleConfirmSave} className="mt-4 space-y-4">
            {/* Credit / Payment Toggle */}
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-cream p-1">
              <button
                type="button"
                onClick={() => setEntryType("credit")}
                className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition ${
                  entryType === "credit"
                    ? "bg-terracotta text-white shadow-sm"
                    : "text-muted hover:text-text"
                }`}
              >
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                <span>{lang === "ur" ? "ادھار" : "Credit"}</span>
              </button>
              <button
                type="button"
                onClick={() => setEntryType("payment")}
                className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition ${
                  entryType === "payment"
                    ? "bg-ink text-white shadow-sm"
                    : "text-muted hover:text-text"
                }`}
              >
                <ArrowDownLeft className="h-4 w-4 text-gold" aria-hidden="true" />
                <span>{lang === "ur" ? "وصولی" : "Payment"}</span>
              </button>
            </div>

            {/* Customer Picker */}
            <div
              className={`rounded-2xl p-3 ${
                flagged.has("customer") || !selectedCustomerId
                  ? "border-2 border-gold bg-gold/10"
                  : "border border-border bg-cream/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="confirm-customer"
                  className="text-xs font-bold text-text"
                >
                  Customer *
                  {(flagged.has("customer") || !selectedCustomerId) && (
                    <span className="ms-1.5 inline-block rounded bg-gold/40 px-1.5 py-0.5 text-[10px] font-bold text-text">
                      Needs review
                    </span>
                  )}
                </label>
                <button
                  type="button"
                  onClick={() => setCreatingCustomer((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-ink underline"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create new</span>
                </button>
              </div>

              {processed.customerMatch.status === "ambiguous" &&
                processed.customerMatch.candidates.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {processed.customerMatch.candidates.map((cand) => (
                      <button
                        key={cand.customer.id}
                        type="button"
                        onClick={() => setSelectedCustomerId(cand.customer.id)}
                        className={`min-h-10 rounded-xl border px-3 text-xs font-semibold ${
                          selectedCustomerId === cand.customer.id
                            ? "border-ink bg-ink text-white"
                            : "border-border bg-surface text-text"
                        }`}
                      >
                        {cand.customer.name}
                      </button>
                    ))}
                  </div>
                )}

              <select
                id="confirm-customer"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                required
                className="mt-2 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-sm font-medium text-text outline-none focus:border-ink"
              >
                <option value="">— Select customer —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {typeof c.balancePkr === "number"
                      ? ` (${formatPKR(c.balancePkr, { lang })})`
                      : ""}
                  </option>
                ))}
              </select>

              {creatingCustomer && (
                <div className="mt-3 space-y-2 rounded-xl border border-border bg-surface p-3">
                  <input
                    type="text"
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    placeholder="New customer name"
                    className="min-h-11 w-full rounded-lg border border-border bg-cream/60 px-3 text-sm text-text"
                  />
                  <input
                    type="tel"
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    placeholder="Mobile (optional, e.g. 0300 1234567)"
                    className="min-h-11 w-full rounded-lg border border-border bg-cream/60 px-3 text-sm text-text"
                  />
                  <button
                    type="button"
                    onClick={handleCreateInlineCustomer}
                    disabled={savingNewCust || !newCustName.trim()}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-ink px-3 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {savingNewCust ? "Creating..." : "Save & Select Customer"}
                  </button>
                </div>
              )}
            </div>

            {/* Amount */}
            <div
              className={`rounded-2xl p-3 ${
                flagged.has("amount") || !amountValid
                  ? "border-2 border-gold bg-gold/10"
                  : "border border-border bg-cream/40"
              }`}
            >
              <label
                htmlFor="confirm-amount"
                className="block text-xs font-bold text-text"
              >
                Amount (PKR) *
                {(flagged.has("amount") || !amountValid) && (
                  <span className="ms-1.5 inline-block rounded bg-gold/40 px-1.5 py-0.5 text-[10px] font-bold text-text">
                    Needs review
                  </span>
                )}
              </label>
              <input
                id="confirm-amount"
                type="number"
                inputMode="numeric"
                min={1}
                max={1000000}
                step={1}
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Enter whole PKR amount"
                className="mt-1.5 min-h-12 w-full rounded-xl border border-border bg-surface px-3.5 text-lg font-bold text-text outline-none focus:border-ink"
              />
            </div>

            {/* Date & Promise Date */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div
                className={`rounded-2xl p-3 ${
                  flagged.has("date")
                    ? "border-2 border-gold bg-gold/10"
                    : "border border-border bg-cream/40"
                }`}
              >
                <label
                  htmlFor="confirm-date"
                  className="block text-xs font-bold text-text"
                >
                  Entry Date
                  {flagged.has("date") && (
                    <span className="ms-1.5 inline-block rounded bg-gold/40 px-1.5 py-0.5 text-[10px] font-bold text-text">
                      Check date
                    </span>
                  )}
                </label>
                <input
                  id="confirm-date"
                  type="date"
                  required
                  value={occurredOn}
                  onChange={(e) => setOccurredOn(e.target.value)}
                  className="mt-1.5 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-sm text-text"
                />
              </div>

              <div
                className={`rounded-2xl p-3 ${
                  flagged.has("promise")
                    ? "border-2 border-gold bg-gold/10"
                    : "border border-border bg-cream/40"
                }`}
              >
                <label
                  htmlFor="confirm-promise"
                  className="block text-xs font-bold text-text"
                >
                  Promise Date (optional)
                  {flagged.has("promise") && (
                    <span className="ms-1.5 inline-block rounded bg-gold/40 px-1.5 py-0.5 text-[10px] font-bold text-text">
                      Check promise
                    </span>
                  )}
                </label>
                <input
                  id="confirm-promise"
                  type="date"
                  value={promisedDate}
                  onChange={(e) => {
                    setPromisedDate(e.target.value);
                    if (entryType === "payment" && e.target.value) {
                      setIncludeRemainderPromise(true);
                    }
                  }}
                  className="mt-1.5 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-sm text-text"
                />
              </div>
            </div>

            {entryType === "payment" &&
              remainingAfterPayment > 0 &&
              promisedDate && (
                <label className="flex min-h-12 items-center gap-2.5 rounded-2xl border border-ink/25 bg-mint/60 px-3.5 py-2.5 text-xs font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={includeRemainderPromise}
                    onChange={(e) =>
                      setIncludeRemainderPromise(e.target.checked)
                    }
                    className="h-5 w-5 accent-ink"
                  />
                  <span>
                    Remaining {formatPKR(remainingAfterPayment, { lang })}{" "}
                    promised by {promisedDate}
                  </span>
                </label>
              )}

            <div>
              <label
                htmlFor="confirm-note"
                className="mb-1 block text-xs font-bold text-text"
              >
                Items / Note
              </label>
              <input
                id="confirm-note"
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Items or note"
                className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-sm text-text outline-none focus:border-ink"
              />
            </div>

            <button
              type="submit"
              disabled={!canSaveNow}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 text-base font-semibold text-white transition hover:bg-ink-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>
                  {entryType === "credit"
                    ? advisorChip?.warn
                      ? "Give Anyway & Save Credit"
                      : "Confirm & Save Credit"
                    : "Confirm & Save Payment"}
                </span>
              )}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
