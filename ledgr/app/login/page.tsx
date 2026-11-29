"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Lock, Phone, Store, User } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useToast } from "@/components/ToastProvider";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const initialTab = searchParams.get("tab") === "register" ? "register" : "login";
  const nextPath = searchParams.get("next") || "/shop";

  const [mode, setMode] = useState<"login" | "register">(initialTab);
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [shopName, setShopName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { phone, pin }
          : { shopName, ownerName, phone, pin };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Authentication failed. Please check your details.");
        return;
      }

      showToast(
        mode === "login" ? "Welcome back!" : "Shop created successfully!",
        "success"
      );
      router.push(nextPath.startsWith("/shop") ? nextPath : "/shop");
      router.refresh();
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-3xl border border-border bg-surface p-6 shadow-sm">
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-cream p-1">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          className={`min-h-12 rounded-xl text-sm font-semibold transition ${
            mode === "login"
              ? "bg-ink text-white shadow-sm"
              : "text-muted hover:text-text"
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setError(null);
          }}
          className={`min-h-12 rounded-xl text-sm font-semibold transition ${
            mode === "register"
              ? "bg-ink text-white shadow-sm"
              : "text-muted hover:text-text"
          }`}
        >
          Create Shop
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-2xl border border-terracotta/30 bg-terracotta/10 p-3.5 text-sm font-medium text-terracotta"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {mode === "register" && (
          <>
            <div>
              <label
                htmlFor="shopName"
                className="mb-1.5 block text-sm font-semibold text-text"
              >
                Shop Name
              </label>
              <div className="relative">
                <Store
                  className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  id="shopName"
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="e.g. Al-Madina Kiryana Store"
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 ps-10 pe-3.5 text-base text-text outline-none focus:border-ink focus:ring-2 focus:ring-ink/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="ownerName"
                className="mb-1.5 block text-sm font-semibold text-text"
              >
                Owner Name
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  id="ownerName"
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Muhammad Usman"
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 ps-10 pe-3.5 text-base text-text outline-none focus:border-ink focus:ring-2 focus:ring-ink/20"
                />
              </div>
            </div>
          </>
        )}

        <div>
          <label
            htmlFor="phone"
            className="mb-1.5 block text-sm font-semibold text-text"
          >
            Mobile Number
          </label>
          <div className="relative">
            <Phone
              className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              id="phone"
              type="tel"
              inputMode="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0300 1234567"
              className="min-h-12 w-full rounded-xl border border-border bg-cream/60 ps-10 pe-3.5 text-base text-text outline-none focus:border-ink focus:ring-2 focus:ring-ink/20"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="pin"
            className="mb-1.5 block text-sm font-semibold text-text"
          >
            4–6 Digit PIN
          </label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              id="pin"
              type="password"
              inputMode="numeric"
              pattern="\d{4,6}"
              minLength={4}
              maxLength={6}
              required
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="••••"
              className="min-h-12 w-full rounded-xl border border-border bg-cream/60 ps-10 pe-3.5 text-base tracking-widest text-text outline-none focus:border-ink focus:ring-2 focus:ring-ink/20"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 text-base font-semibold text-white transition hover:bg-ink-700 disabled:opacity-60"
        >
          <span>
            {submitting
              ? "Please wait..."
              : mode === "login"
                ? "Sign In"
                : "Create Shop"}
          </span>
          <ArrowRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
        </button>
      </form>

      <div className="mt-6 border-t border-border pt-4 text-center">
        <p className="text-xs text-muted">Want to explore first?</p>
        <Link
          href="/demo"
          className="mt-2 inline-flex min-h-12 w-full items-center justify-center rounded-2xl border border-ink/25 bg-mint/60 px-4 text-sm font-semibold text-ink hover:bg-mint"
        >
          Try Demo Kiryana Store (One Tap)
        </Link>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Link href="/">
            <Logo variant="full" size={44} urduLockup />
          </Link>
        </div>
        <Suspense
          fallback={
            <div className="h-96 animate-pulse rounded-3xl border border-border bg-surface" />
          }
        >
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
