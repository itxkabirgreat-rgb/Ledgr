"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Upload,
} from "lucide-react";
import { formatPKR } from "@/lib/balance";
import { computeTotalsCheck, type ProcessedImportRow } from "@/lib/import";
import type { KnownCustomerForVoice } from "@/lib/voice/process";
import type { UiLanguage } from "@/lib/i18n";
import { useToast } from "@/components/ToastProvider";

interface ImportClientProps {
  customers: KnownCustomerForVoice[];
  defaultYear: number;
  lang: UiLanguage;
}

const MAX_DIMENSION = 1600;
const MAX_IMAGE_BYTES = 1_200_000;

async function compressImageToJpegBase64(file: File): Promise<{
  mimeType: "image/jpeg";
  data: string;
}> {
  if (!file.type.startsWith("image/")) {
    throw new Error(`"${file.name}" is not a valid image file.`);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not decode image."));
    el.src = dataUrl;
  });

  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable in this browser.");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  for (const quality of [0.82, 0.68, 0.52]) {
    const jpegUrl = canvas.toDataURL("image/jpeg", quality);
    const base64 = jpegUrl.split(",")[1] ?? "";
    const approxBytes = Math.ceil((base64.length * 3) / 4);
    if (approxBytes <= MAX_IMAGE_BYTES) {
      return { mimeType: "image/jpeg", data: base64 };
    }
  }

  throw new Error(`"${file.name}" is too large even after compression.`);
}

export function ImportClient({
  customers,
  defaultYear,
  lang,
}: ImportClientProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [pageYear, setPageYear] = useState(defaultYear);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<ProcessedImportRow[]>([]);
  const [pageTotalPkr, setPageTotalPkr] = useState<number | null>(null);

  async function handleFilesSelected(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    if (files.length > 3) {
      setError("Please select up to 3 photos at a time.");
      return;
    }

    setError(null);
    setParsing(true);
    try {
      const compressed = [];
      for (const file of files) {
        compressed.push(await compressImageToJpegBase64(file));
      }

      const res = await fetch("/api/import/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: compressed, pageYear }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not parse ledger photo.");
        return;
      }

      setRows(data.rows ?? []);
      setPageTotalPkr(data.pageTotalPkr ?? null);
      showToast(`Found ${(data.rows ?? []).length} rows. Review before saving.`, "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process photo.");
    } finally {
      setParsing(false);
      e.target.value = "";
    }
  }

  const totals = useMemo(
    () => computeTotalsCheck(rows, pageTotalPkr),
    [rows, pageTotalPkr]
  );

  const selectedRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.selected &&
          r.type !== "unknown" &&
          r.amountPkr &&
          r.amountPkr > 0 &&
          r.occurredOn &&
          r.customerName.trim()
      ),
    [rows]
  );

  function updateRow(idx: number, patch: Partial<ProcessedImportRow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  async function handleCommit() {
    if (selectedRows.length === 0 || committing) return;
    setCommitting(true);
    setError(null);
    try {
      const payloadRows = selectedRows.map((r) => ({
        clientRequestId: r.clientRequestId,
        customerId: r.customerMatch.matchedCustomerId,
        customerName: r.customerMatch.matchedCustomerName || r.customerName,
        type: r.type as "credit" | "payment",
        amountPkr: r.amountPkr!,
        occurredOn: r.occurredOn!,
        note: r.description,
      }));

      const res = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: payloadRows }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Import failed. Nothing was saved.");
        return;
      }

      showToast(
        `Imported ${data.importedCount} entries (${data.createdCustomersCount} new customers).`,
        "success"
      );
      setRows([]);
      setPageTotalPkr(null);
      router.push("/shop/customers");
      router.refresh();
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold text-text">
          {lang === "ur" ? "بہی کھاتہ تصویر امپورٹ" : "Bahi-Khata Photo Import"}
        </h1>
        <p className="mt-1 text-xs text-muted">
          {lang === "ur"
            ? "کاغذی کھاتے کے 1 سے 3 صفحات کی تصویر اپلوڈ کریں۔ محفوظ کرنے سے پہلے ہر سطر خود چیک کریں۔"
            : "Upload 1 to 3 photos of your paper ledger. Nothing is saved until you review and confirm."}
        </p>
      </div>

      {/* Upload Box */}
      <section className="rounded-3xl border border-border bg-surface p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="text-xs font-semibold text-text">
            Page Year:
            <input
              type="number"
              min={2020}
              max={2100}
              value={pageYear}
              onChange={(e) =>
                setPageYear(Number.parseInt(e.target.value, 10) || defaultYear)
              }
              className="ms-2 w-24 rounded-lg border border-border bg-cream px-2.5 py-1.5 text-sm font-bold text-text"
            />
          </label>

          <a
            href="/samples/bahi-khata-sample.svg"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-ink underline"
          >
            View fictional sample page
          </a>
        </div>

        <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink/30 bg-cream/60 p-5 text-center transition hover:bg-mint/40">
          {parsing ? (
            <>
              <Loader2 className="h-8 w-8 animate-spin text-ink" aria-hidden="true" />
              <span className="text-sm font-semibold text-text">
                Reading handwritten ledger rows...
              </span>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-ink">
                <Camera className="h-6 w-6" aria-hidden="true" />
                <Upload className="h-6 w-6" aria-hidden="true" />
              </div>
              <span className="text-sm font-semibold text-text">
                Tap to take photo or choose up to 3 ledger images
              </span>
              <span className="text-xs text-muted">
                Auto-compressed to JPEG (&lt;= 1.2 MB each)
              </span>
            </>
          )}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            disabled={parsing}
            onChange={handleFilesSelected}
            className="sr-only"
          />
        </label>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-terracotta/30 bg-terracotta/10 p-3 text-xs font-semibold text-terracotta"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Editable Review Table */}
      {rows.length > 0 && (
        <section className="space-y-3 rounded-3xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-text">
              Review Rows ({selectedRows.length}/{rows.length} selected)
            </h2>
            <div className="text-xs font-semibold text-text">
              Selected Sum: {formatPKR(totals.selectedSumPkr, { lang })}
              {totals.pageTotalPkr !== null && (
                <span
                  className={`ms-2 rounded-full px-2 py-0.5 ${
                    totals.matches
                      ? "bg-mint text-ink"
                      : "bg-gold/30 text-text"
                  }`}
                >
                  Page Total: {formatPKR(totals.pageTotalPkr, { lang })}{" "}
                  {totals.matches ? "(Matches)" : "(Mismatch — check rows)"}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            {rows.map((r, idx) => {
              const lowConf = r.confidence < 0.7 || r.dateFlagged || Boolean(r.issue);
              return (
                <div
                  key={r.clientRequestId}
                  className={`rounded-2xl border p-3 text-xs space-y-2 ${
                    r.isDuplicate
                      ? "border-terracotta/40 bg-terracotta/8"
                      : lowConf
                        ? "border-gold bg-gold/12"
                        : "border-border bg-cream/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex min-h-10 items-center gap-2 font-semibold text-text">
                      <input
                        type="checkbox"
                        checked={r.selected}
                        onChange={(e) =>
                          updateRow(idx, { selected: e.target.checked })
                        }
                        className="h-5 w-5 accent-ink"
                      />
                      <span>Row {idx + 1}</span>
                    </label>

                    <div className="flex flex-wrap gap-1">
                      <span className="rounded-full bg-surface px-2 py-0.5 font-semibold text-ink border border-border">
                        {r.customerMatch.status === "exact"
                          ? "Exact match"
                          : r.customerMatch.status === "fuzzy"
                            ? `Merge -> ${r.customerMatch.matchedCustomerName}`
                            : "New customer"}
                      </span>
                      {r.isDuplicate && (
                        <span className="rounded-full bg-terracotta/20 px-2 py-0.5 font-bold text-terracotta">
                          Possible duplicate
                        </span>
                      )}
                      {lowConf && (
                        <span className="rounded-full bg-gold/40 px-2 py-0.5 font-bold text-text">
                          Needs review{r.issue ? `: ${r.issue}` : ""}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      value={r.customerMatch.matchedCustomerId ?? "__NEW__"}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "__NEW__") {
                          updateRow(idx, {
                            customerMatch: {
                              status: "new",
                              matchedCustomerId: null,
                              matchedCustomerName: null,
                            },
                          });
                        } else {
                          const found = customers.find((c) => c.id === val);
                          updateRow(idx, {
                            customerMatch: {
                              status: "exact",
                              matchedCustomerId: val,
                              matchedCustomerName: found?.name ?? r.customerName,
                            },
                          });
                        }
                      }}
                      className="min-h-11 rounded-xl border border-border bg-surface px-2.5 text-xs text-text"
                    >
                      <option value="__NEW__">
                        + Create new: {r.customerName || "(enter name)"}
                      </option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>

                    <div className="flex gap-2">
                      <select
                        value={r.type}
                        onChange={(e) =>
                          updateRow(idx, {
                            type: e.target.value as "credit" | "payment" | "unknown",
                          })
                        }
                        className="min-h-11 rounded-xl border border-border bg-surface px-2 text-xs text-text"
                      >
                        <option value="credit">Credit</option>
                        <option value="payment">Payment</option>
                        <option value="unknown">Unknown</option>
                      </select>

                      <input
                        type="number"
                        min={1}
                        value={r.amountPkr ?? ""}
                        onChange={(e) =>
                          updateRow(idx, {
                            amountPkr: Number.parseInt(e.target.value, 10) || null,
                          })
                        }
                        placeholder="PKR"
                        className="min-h-11 flex-1 rounded-xl border border-border bg-surface px-2.5 text-xs font-bold text-text"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="date"
                      value={r.occurredOn ?? ""}
                      onChange={(e) =>
                        updateRow(idx, {
                          occurredOn: e.target.value || null,
                          dateFlagged: !e.target.value,
                        })
                      }
                      className="min-h-11 rounded-xl border border-border bg-surface px-2.5 text-xs text-text"
                    />
                    <input
                      type="text"
                      value={r.description}
                      onChange={(e) =>
                        updateRow(idx, { description: e.target.value })
                      }
                      placeholder="Description / items"
                      className="min-h-11 rounded-xl border border-border bg-surface px-2.5 text-xs text-text"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleCommit}
            disabled={selectedRows.length === 0 || committing}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 text-sm font-semibold text-white hover:bg-ink-700 disabled:opacity-50"
          >
            {committing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-gold" />
                <span>Importing atomically...</span>
              </>
            ) : (
              <>
                <FileCheck2 className="h-4 w-4 text-gold" />
                <span>Confirm &amp; Import {selectedRows.length} Entries</span>
              </>
            )}
          </button>
        </section>
      )}
    </div>
  );
}
