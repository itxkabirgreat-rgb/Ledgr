"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Loader2, Play } from "lucide-react";

interface EvalResponse {
  summary: {
    total: number;
    fixedNow: string;
    intentAccuracy: number;
    customerAccuracy: number;
    amountAccuracy: number;
    dateAccuracy: number;
    exactMatchAccuracy: number;
  };
  markdown: string;
  rows: {
    id: string;
    category: string;
    ok: boolean;
    intentMatch: boolean;
    customerMatch: boolean;
    amountMatch: boolean;
    dateMatch: boolean;
    errorKind?: string;
  }[];
}

export function EvalClient({ shopName }: { shopName: string }) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EvalResponse | null>(null);
  const [copied, setCopied] = useState(false);

  async function runEval() {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/eval/run", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Eval run failed.");
        return;
      }
      setResult(data as EvalResponse);
    } catch {
      setError("Network error running eval.");
    } finally {
      setRunning(false);
    }
  }

  async function copyMarkdown() {
    if (!result) return;
    await navigator.clipboard.writeText(result.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-8">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold text-text">
            Ledgr Voice Eval Harness
          </h1>
          <p className="text-xs text-muted">
            Shop: {shopName} · Fixed now: 2026-11-30 (Monday, Asia/Karachi) · 40
            text fixtures
          </p>
        </div>
        <Link href="/shop" className="text-sm font-semibold text-ink underline">
          Back to Shop
        </Link>
      </div>

      <div className="rounded-2xl border border-gold/50 bg-gold/15 p-4 text-xs text-text">
        <strong>Variance reminder:</strong> LLM outputs can vary slightly across
        runs even at temperature 0. Run this harness <strong>3 times</strong>{" "}
        and report the observed min–max range in your README evaluation table.
      </div>

      <button
        type="button"
        onClick={runEval}
        disabled={running}
        className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-ink px-6 text-sm font-semibold text-white hover:bg-ink-700 disabled:opacity-60"
      >
        {running ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-gold" />
            <span>Running 40 fixtures (concurrency 3)...</span>
          </>
        ) : (
          <>
            <Play className="h-4 w-4 text-gold" />
            <span>Run 40-Case Eval</span>
          </>
        )}
      </button>

      {error && (
        <div className="rounded-xl border border-terracotta/40 bg-terracotta/10 p-3 text-sm text-terracotta">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ["Intent", `${result.summary.intentAccuracy}%`],
              ["Customer", `${result.summary.customerAccuracy}%`],
              ["Amount", `${result.summary.amountAccuracy}%`],
              ["Dates", `${result.summary.dateAccuracy}%`],
              ["Exact", `${result.summary.exactMatchAccuracy}%`],
            ].map(([label, val]) => (
              <div
                key={label}
                className="rounded-2xl border border-border bg-surface p-3 text-center"
              >
                <div className="text-xs text-muted">{label}</div>
                <div className="mt-1 font-display text-xl font-bold text-ink">
                  {val}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-text">Markdown Export</h2>
              <button
                type="button"
                onClick={copyMarkdown}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold text-ink"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? "Copied" : "Copy Markdown"}</span>
              </button>
            </div>
            <pre className="mt-2 overflow-x-auto rounded-xl bg-cream p-3 text-xs text-text">
              {result.markdown}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
