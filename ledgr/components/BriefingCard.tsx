"use client";

import { useEffect, useState } from "react";
import { Loader2, Sparkles, Square, Volume2 } from "lucide-react";
import type { UiLanguage } from "@/lib/i18n";

interface BriefingCardProps {
  lang: UiLanguage;
}

export function BriefingCard({ lang }: BriefingCardProps) {
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/briefing?lang=${lang}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((data) => {
        if (!cancelled) {
          setText(data.text ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Daily briefing is temporarily unavailable.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [lang]);

  function toggleSpeak() {
    if (!text) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setVoiceNote(
        lang === "ur"
          ? "اس ڈیوائس پر آڈیو ریڈنگ دستیاب نہیں — اوپر متن پڑھیں۔"
          : "Audio speech is not supported on this device — read the summary above."
      );
      return;
    }

    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    const voices = window.speechSynthesis.getVoices();
    if (lang === "ur") {
      const urVoice = voices.find((v) =>
        v.lang.toLowerCase().startsWith("ur")
      );
      if (!urVoice) {
        setVoiceNote(
          "اس براؤزر میں اردو آواز انسٹال نہیں ہے۔ براہ کرم بڑے حروف میں اوپر خلاصہ پڑھیں۔"
        );
        return;
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.voice = urVoice;
      utter.lang = urVoice.lang;
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setVoiceNote(null);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
      return;
    }

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-PK";
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setVoiceNote(null);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  }

  return (
    <section className="rounded-2xl border border-ink/20 bg-surface p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-ink">
          <Sparkles className="h-4 w-4 text-gold" aria-hidden="true" />
          <h2>{lang === "ur" ? "آج کا آڈیو خلاصہ" : "Daily Briefing"}</h2>
        </div>

        {text && (
          <button
            type="button"
            onClick={toggleSpeak}
            aria-label={speaking ? "Stop audio briefing" : "Play audio briefing"}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-mint px-3 text-xs font-semibold text-ink hover:bg-mint/80"
          >
            {speaking ? (
              <>
                <Square className="h-3.5 w-3.5 fill-ink" aria-hidden="true" />
                <span>{lang === "ur" ? "روکیں" : "Stop"}</span>
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                <span>{lang === "ur" ? "سنیں" : "Listen"}</span>
              </>
            )}
          </button>
        )}
      </div>

      {loading ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{lang === "ur" ? "خلاصہ تیار ہو رہا ہے..." : "Loading today's briefing..."}</span>
        </div>
      ) : error ? (
        <p className="mt-2 text-xs text-muted">{error}</p>
      ) : (
        <p className="mt-2.5 text-base leading-relaxed font-medium text-text">
          {text}
        </p>
      )}

      {voiceNote && (
        <p className="mt-2 text-xs font-medium text-muted">{voiceNote}</p>
      )}
    </section>
  );
}
