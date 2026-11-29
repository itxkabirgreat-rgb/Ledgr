"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus, Search, UserPlus, X } from "lucide-react";
import { formatPKR } from "@/lib/balance";
import { formatPhoneDisplay } from "@/lib/phone";
import { matchCustomers } from "@/lib/names";
import { t, type UiLanguage } from "@/lib/i18n";
import { StatusChip } from "@/components/StatusChip";
import { useToast } from "@/components/ToastProvider";

export interface CustomerListItem {
  id: string;
  name: string;
  aliases: string[];
  phone: string | null;
  relationship: "new" | "regular" | "family";
  notes: string;
  balancePkr: number;
  hasDisputed: boolean;
  oldestUnpaidDays: number | null;
  brokenPromises: number;
  openPromises: number;
}

interface CustomersClientProps {
  initialCustomers: CustomerListItem[];
  lang: UiLanguage;
}

export function CustomersClient({
  initialCustomers,
  lang,
}: CustomersClientProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [query, setQuery] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [aliasesInput, setAliasesInput] = useState("");
  const [relationship, setRelationship] = useState<"new" | "regular" | "family">("regular");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    if (!query.trim()) return initialCustomers;
    return matchCustomers(query, initialCustomers).map((m) => m.customer);
  }, [query, initialCustomers]);

  async function handleCreateCustomer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    try {
      const aliases = aliasesInput
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean);

      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone: phone.trim() || null,
          aliases,
          relationship,
          notes,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error ?? "Could not add customer", "error");
        return;
      }

      showToast("Customer added!", "success");
      setShowAdd(false);
      setName("");
      setPhone("");
      setAliasesInput("");
      setNotes("");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-display text-xl font-bold text-text">
          {t(lang, "customersTitle")} ({initialCustomers.length})
        </h1>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-700"
        >
          <UserPlus className="h-4 w-4 text-gold" aria-hidden="true" />
          <span>{t(lang, "addCustomer")}</span>
        </button>
      </div>

      {/* Fuzzy Search Input */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t(lang, "searchCustomersPlaceholder")}
          aria-label={t(lang, "searchCustomersPlaceholder")}
          className="min-h-12 w-full rounded-2xl border border-border bg-surface ps-10 pe-4 text-base text-text outline-none focus:border-ink focus:ring-2 focus:ring-ink/20"
        />
      </div>

      {/* Customer List */}
      {initialCustomers.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center">
          <p className="text-sm text-muted">{t(lang, "noCustomersYet")}</p>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-ink px-5 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t(lang, "addCustomer")}</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-6 text-center text-sm text-muted">
          {t(lang, "noCustomersMatch")}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filtered.map((c) => {
            const owes = c.balancePkr > 0;
            const settled = c.balancePkr === 0;
            return (
              <li key={c.id}>
                <Link
                  href={`/shop/customers/${c.id}`}
                  className="flex min-h-20 items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 transition hover:border-ink/40"
                >
                  <div className="min-w-0 flex-1 text-start">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-display text-base font-bold text-text">
                        {c.name}
                      </span>
                      {c.relationship === "new" && (
                        <StatusChip variant="new" label={t(lang, "relationshipNew")} />
                      )}
                    </div>

                    {c.phone && (
                      <div className="mt-0.5 text-xs text-muted" dir="ltr">
                        {formatPhoneDisplay(c.phone)}
                      </div>
                    )}

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {c.brokenPromises > 0 && (
                        <StatusChip
                          variant="broken"
                          label={`${c.brokenPromises} ${t(lang, "promiseBroken")}`}
                        />
                      )}
                      {c.hasDisputed && (
                        <StatusChip variant="disputed" label={t(lang, "disputed")} />
                      )}
                      {c.openPromises > 0 && c.brokenPromises === 0 && (
                        <StatusChip variant="open" label={t(lang, "promiseOpen")} />
                      )}
                      {c.oldestUnpaidDays !== null && c.oldestUnpaidDays > 0 && (
                        <span className="inline-flex items-center rounded-full bg-cream px-2 py-0.5 text-[11px] font-medium text-muted">
                          {c.oldestUnpaidDays}d unpaid
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-end">
                      <div
                        className={`font-display text-base font-bold ${
                          owes
                            ? "text-terracotta"
                            : settled
                              ? "text-muted"
                              : "text-ink"
                        }`}
                      >
                        {formatPKR(c.balancePkr, { lang })}
                      </div>
                      <div className="text-[11px] font-medium text-muted">
                        {owes
                          ? t(lang, "balanceOwed")
                          : settled
                            ? t(lang, "balanceSettled")
                            : t(lang, "balanceAdvance")}
                      </div>
                    </div>
                    <ChevronRight
                      className="h-5 w-5 text-muted rtl:rotate-180"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {/* Add Customer Modal */}
      {showAdd && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, "addCustomer")}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
        >
          <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-text">
                {t(lang, "addCustomer")}
              </h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                aria-label="Close"
                className="flex h-12 w-12 items-center justify-center rounded-xl text-muted hover:bg-cream"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomer} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-text">
                  Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Bilal Ahmed / بلال احمد"
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-text">
                  {t(lang, "phoneLabel")} (optional)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0300 1234567"
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-text">
                  Aliases (comma-separated, optional)
                </label>
                <input
                  type="text"
                  value={aliasesInput}
                  onChange={(e) => setAliasesInput(e.target.value)}
                  placeholder="e.g. Bilaal, Butt Sahab"
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-text">
                  Relationship
                </label>
                <select
                  value={relationship}
                  onChange={(e) =>
                    setRelationship(e.target.value as "new" | "regular" | "family")
                  }
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
                >
                  <option value="new">{t(lang, "relationshipNew")}</option>
                  <option value="regular">{t(lang, "relationshipRegular")}</option>
                  <option value="family">{t(lang, "relationshipFamily")}</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-text">
                  Notes (optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Street 4, settles monthly"
                  className="min-h-12 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base text-text outline-none focus:border-ink"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-ink px-5 text-base font-semibold text-white hover:bg-ink-700 disabled:opacity-60"
              >
                {submitting ? "Saving..." : t(lang, "addCustomer")}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
