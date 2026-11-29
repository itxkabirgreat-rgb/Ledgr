import { randomUUID } from "node:crypto";
import { z } from "zod";
import { todayKarachi } from "./dates";
import { matchCustomers, normalizeName, type MatchableCustomer } from "./names";

export const importRowFromModelSchema = z
  .object({
    day: z.number().int().min(1).max(31).nullable(),
    month: z.number().int().min(1).max(12).nullable(),
    year: z.number().int().min(2020).max(2100).nullable(),
    customer_name: z.string().trim().max(120).nullable(),
    description: z.string().trim().max(240).nullable(),
    amount_pkr: z.number().int().min(1).max(1_000_000).nullable(),
    type: z.enum(["credit", "payment", "unknown"]),
    confidence: z.number().min(0).max(1),
    issue: z.string().trim().max(120).nullable(),
  })
  .strict();

export const importParseModelOutputSchema = z
  .object({
    rows: z.array(importRowFromModelSchema).max(100),
    page_total_pkr: z.number().int().min(0).nullable(),
  })
  .strict();

export type ImportRowFromModel = z.infer<typeof importRowFromModelSchema>;
export type ImportParseModelOutput = z.infer<typeof importParseModelOutputSchema>;

export interface ProcessedImportRow {
  clientRequestId: string;
  day: number | null;
  month: number | null;
  year: number | null;
  occurredOn: string | null;
  dateFlagged: boolean;
  customerName: string;
  customerMatch: {
    status: "exact" | "fuzzy" | "new";
    matchedCustomerId: string | null;
    matchedCustomerName: string | null;
  };
  description: string;
  amountPkr: number | null;
  type: "credit" | "payment" | "unknown";
  confidence: number;
  issue: string | null;
  isDuplicate: boolean;
  selected: boolean;
}

export interface ExistingEntryFingerprint {
  customerId: string;
  amountPkr: number;
  occurredOn: string;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Assembles a valid YYYY-MM-DD date from model-read day/month/year + user pageYear.
 * Gemini NEVER outputs final dates; code assembles and validates them here.
 */
export function assembleImportDate(
  day: number | null,
  month: number | null,
  year: number | null,
  pageYear: number
): { iso: string | null; flagged: boolean } {
  if (day === null || month === null) {
    return { iso: null, flagged: true };
  }
  const y = year ?? pageYear;
  if (!Number.isInteger(y) || y < 2020 || y > 2100) {
    return { iso: null, flagged: true };
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { iso: null, flagged: true };
  }
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth(y, month)) {
    return { iso: null, flagged: true };
  }

  return {
    iso: `${String(y).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    flagged: false,
  };
}

export function computeTotalsCheck(
  rows: readonly { selected: boolean; amountPkr: number | null }[],
  pageTotalPkr: number | null
): { selectedSumPkr: number; pageTotalPkr: number | null; matches: boolean | null } {
  const selectedSumPkr = rows.reduce(
    (sum, r) => (r.selected && r.amountPkr ? sum + Math.trunc(r.amountPkr) : sum),
    0
  );
  if (pageTotalPkr === null) {
    return { selectedSumPkr, pageTotalPkr: null, matches: null };
  }
  return {
    selectedSumPkr,
    pageTotalPkr,
    matches: selectedSumPkr === pageTotalPkr,
  };
}

export function processImportedRows(options: {
  modelOutput: ImportParseModelOutput;
  knownCustomers: readonly MatchableCustomer[];
  existingEntries: readonly ExistingEntryFingerprint[];
  pageYear?: number;
  now?: Date;
}): {
  rows: ProcessedImportRow[];
  pageTotalPkr: number | null;
  totalsCheck: {
    selectedSumPkr: number;
    pageTotalPkr: number | null;
    matches: boolean | null;
  };
} {
  const now = options.now ?? new Date();
  const defaultYear =
    options.pageYear ?? Number.parseInt(todayKarachi(now).slice(0, 4), 10);

  const existingSet = new Set(
    options.existingEntries.map(
      (e) => `${e.customerId}|${e.amountPkr}|${e.occurredOn}`
    )
  );

  const rows: ProcessedImportRow[] = options.modelOutput.rows.map((r) => {
    const assembled = assembleImportDate(r.day, r.month, r.year, defaultYear);
    const rawName = (r.customer_name ?? "").trim();

    let customerMatch: ProcessedImportRow["customerMatch"] = {
      status: "new",
      matchedCustomerId: null,
      matchedCustomerName: null,
    };

    if (rawName) {
      const matches = matchCustomers(rawName, options.knownCustomers, 0.72);
      if (matches.length > 0) {
        const top = matches[0];
        const exact =
          normalizeName(top.customer.name) === normalizeName(rawName) ||
          (top.customer.aliases ?? []).some(
            (a) => normalizeName(a) === normalizeName(rawName)
          );
        customerMatch = {
          status: exact ? "exact" : "fuzzy",
          matchedCustomerId: top.customer.id,
          matchedCustomerName: top.customer.name,
        };
      }
    }

    const isDuplicate = Boolean(
      customerMatch.matchedCustomerId &&
        r.amount_pkr &&
        assembled.iso &&
        existingSet.has(
          `${customerMatch.matchedCustomerId}|${r.amount_pkr}|${assembled.iso}`
        )
    );

    const isStruck = Boolean(r.issue && /struck|cross/i.test(r.issue));
    const selected =
      !isStruck &&
      !isDuplicate &&
      r.confidence >= 0.6 &&
      r.type !== "unknown" &&
      Boolean(r.amount_pkr) &&
      Boolean(rawName) &&
      !assembled.flagged;

    return {
      clientRequestId: randomUUID(),
      day: r.day,
      month: r.month,
      year: r.year,
      occurredOn: assembled.iso,
      dateFlagged: assembled.flagged,
      customerName: rawName,
      customerMatch,
      description: (r.description ?? "").trim(),
      amountPkr: r.amount_pkr,
      type: r.type,
      confidence: r.confidence,
      issue: r.issue,
      isDuplicate,
      selected,
    };
  });

  return {
    rows,
    pageTotalPkr: options.modelOutput.page_total_pkr,
    totalsCheck: computeTotalsCheck(rows, options.modelOutput.page_total_pkr),
  };
}

export function buildBahiKhataImportPrompt(): string {
  return [
    "You are extracting handwritten credit ledger (bahi-khata) entries from photos for a Pakistani kiryana shop.",
    "Return ONLY valid JSON matching: { \"rows\": [{ \"day\": int|null, \"month\": int|null, \"year\": int|null, \"customer_name\": string|null, \"description\": string|null, \"amount_pkr\": int|null, \"type\": \"credit\"|\"payment\"|\"unknown\", \"confidence\": number, \"issue\": string|null }], \"page_total_pkr\": int|null }.",
    "RULES:",
    "- Read Urdu script, Roman Urdu, English, and Arabic-Indic / Urdu numerals (۰-۹, ٠-٩) into integer PKR.",
    "- Do NOT invent or assemble full dates: return day, month, year ONLY as visibly written on the page (null if missing).",
    "- Strike-through / crossed-out rows MUST still be listed with issue: \"struck\" and low confidence (<= 0.3).",
    "- Totals / grand-total lines (e.g. 'Total', 'کل میزان') MUST go into page_total_pkr, NOT inside rows[].",
    "- NEVER guess illegible cells: set the unreadable field to null, confidence <= 0.4, and explain briefly in issue.",
  ].join("\n");
}

export const importCommitRowSchema = z
  .object({
    clientRequestId: z.string().uuid(),
    customerId: z.string().uuid().nullable(),
    customerName: z.string().trim().min(1).max(80),
    type: z.enum(["credit", "payment"]),
    amountPkr: z.number().int().min(1).max(1_000_000),
    occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().trim().max(240).optional().default(""),
  })
  .strict();

export const importCommitRequestSchema = z
  .object({
    rows: z.array(importCommitRowSchema).min(1).max(100),
  })
  .strict();
