"use client";

import { useRef, useState, type FormEvent } from "react";
import { Loader2, Mic, Send, Square } from "lucide-react";
import { BriefingCard } from "@/components/BriefingCard";
import {
  AudioRecorderError,
  startAudioRecording,
  type RecorderSession,
} from "@/lib/audioRecorder";
import type { UiLanguage } from "@/lib/i18n";

interface AskMessage {
  role: "user" | "assistant";
  text: string;
  usedFallback?: boolean;
}

const SUGGESTIONS_EN = [
  "Who owes the most right now?",
  "Which promises are overdue?",
  "What is today's summary?",
  "Compare this week with last week",
  "How much does Tariq Butt owe?",
];

const SUGGESTIONS_UR = [
  "سب سے زیادہ ادھار کس پر ہے؟",
  "کون سے وعدے اوورڈیو ہیں؟",
  "آج کا حساب کتنا ہوا؟",
  "اس ہفتے اور پچھلے ہفتے کا موازنہ کریں",
  "عمران شیخ کا کتنا باقی ہے؟",
];

export function AskClient({ lang }: { lang: UiLanguage }) {
  const [messages, setMessages] = useState<AskMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<RecorderSession | null>(null);

  async function askQuestion(q: string) {
    const trimmed = q.trim();
    if (!trimmed || loading) return;

    setError(null);
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed, language: lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not answer right now.");
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.answer ?? "No matching records found.",
          usedFallback: Boolean(data.usedFallback),
        },
      ]);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleMic() {
    if (loading) return;
    if (recording && recorderRef.current) {
      setRecording(false);
      try {
        const audio = await recorderRef.current.stop();
        recorderRef.current = null;
        setLoading(true);
        // Reuse Phase 2 voice parse pipeline to transcribe spoken question
        const parseRes = await fetch("/api/voice/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audio_base64: audio.wavBase64 }),
        });
        const parsed = await parseRes.json().catch(() => ({}));
        setLoading(false);
        const transcript = parsed?.parse?.transcript;
        if (transcript) {
          await askQuestion(transcript);
        } else {
          setError(parsed.error ?? "Could not transcribe audio. Please type your question.");
        }
      } catch (err) {
        recorderRef.current = null;
        setLoading(false);
        setError(
          err instanceof AudioRecorderError
            ? err.message
            : "Could not process voice question."
        );
      }
      return;
    }

    try {
      const session = await startAudioRecording({
        onError: (err) => {
          setRecording(false);
          recorderRef.current = null;
          setError(err.message);
        },
      });
      recorderRef.current = session;
      setRecording(true);
      setError(null);
    } catch (err) {
      setError(
        err instanceof AudioRecorderError
          ? err.message
          : "Microphone unavailable. Please type your question."
      );
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    askQuestion(input);
  }

  const suggestions = lang === "ur" ? SUGGESTIONS_UR : SUGGESTIONS_EN;

  return (
    <div className="space-y-4">
      <h1 className="font-display text-xl font-bold text-text">
        {lang === "ur" ? "لیجر سے پوچھیں" : "Ask Ledgr"}
      </h1>

      <BriefingCard lang={lang} />

      {/* Suggested Questions */}
      <div className="flex flex-wrap gap-1.5">
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => askQuestion(s)}
            className="min-h-10 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text hover:border-ink/40 hover:bg-mint/50 disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="space-y-2.5 rounded-3xl border border-border bg-surface p-4 min-h-48">
        {messages.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted">
            {lang === "ur"
              ? "اپنی دکان کے کھاتے کے بارے میں اردو یا انگریزی میں کوئی بھی سوال پوچھیں۔"
              : "Ask any question about balances, overdue promises, or weekly totals — every number is read directly from your shop ledger."}
          </p>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-line ${
                m.role === "user"
                  ? "ms-8 bg-ink text-white"
                  : "me-8 border border-border bg-cream text-text"
              }`}
            >
              {m.text}
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>{lang === "ur" ? "کھاتہ چیک ہو رہا ہے..." : "Checking your ledger..."}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-terracotta/30 bg-terracotta/10 p-2.5 text-xs font-semibold text-terracotta">
            {error}
          </div>
        )}
      </div>

      {/* Input Bar */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <button
          type="button"
          onClick={handleMic}
          disabled={loading}
          aria-label={recording ? "Stop voice question" : "Speak question"}
          className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border ${
            recording
              ? "border-terracotta bg-terracotta text-white"
              : "border-border bg-surface text-ink"
          }`}
        >
          {recording ? (
            <Square className="h-4 w-4 fill-white" aria-hidden="true" />
          ) : (
            <Mic className="h-5 w-5" aria-hidden="true" />
          )}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={400}
          placeholder={
            lang === "ur"
              ? "سوال لکھیں..."
              : "Ask about balances, overdue promises..."
          }
          className="min-h-12 flex-1 rounded-xl border border-border bg-surface px-3.5 text-sm text-text outline-none focus:border-ink"
        />

        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send question"
          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-ink px-4 text-white disabled:opacity-50"
        >
          <Send className="h-4 w-4 text-gold" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
