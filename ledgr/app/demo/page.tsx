"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Sparkles } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useToast } from "@/components/ToastProvider";

export default function DemoPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enterDemo() {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not open demo shop.");
        return;
      }
      showToast("Signed in to Demo Kiryana Store", "success");
      router.push("/shop");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-6 text-center shadow-sm sm:p-8">
        <div className="flex justify-center">
          <Logo variant="full" size={48} animated urduLockup />
        </div>

        <div className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-gold/20 px-3 py-1 text-xs font-semibold text-text">
          <Sparkles className="h-3.5 w-3.5 text-ink" aria-hidden="true" />
          <span>Interactive Sandbox</span>
        </div>

        <h1 className="mt-3 font-display text-2xl font-bold text-text">
          Demo Kiryana Store
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          Explore Ledgr with 10 fictional customers, ~60 entries across 90 days,
          open &amp; overdue promises, and a disputed entry. You can reset the
          demo data at any time.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-xl border border-terracotta/30 bg-terracotta/10 p-3 text-start text-sm font-medium text-terracotta"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={enterDemo}
          disabled={loading}
          className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-ink-700 disabled:opacity-60"
        >
          <span>{loading ? "Opening Demo Shop..." : "Enter Demo Shop"}</span>
          <ArrowRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
        </button>

        <div className="mt-4 text-xs text-muted">
          Or{" "}
          <Link href="/login" className="font-semibold text-ink underline">
            sign in with your own shop
          </Link>
        </div>
      </div>
    </div>
  );
}
