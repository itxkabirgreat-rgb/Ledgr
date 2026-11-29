import {
  resolveDateExpr,
  todayKarachi,
  type ResolvedDate,
} from "@/lib/dates";
import { matchCustomers, normalizeName, type MatchableCustomer } from "@/lib/names";
import type { ParseResult } from "./schemas";

export interface KnownCustomerForVoice extends MatchableCustomer {
  balancePkr?: number;
}

export type CustomerMatchStatus = "exact" | "ambiguous" | "none" | "missing";

export interface CustomerMatchResult {
  status: CustomerMatchStatus;
  matchedCustomer: KnownCustomerForVoice | null;
  candidates: { customer: KnownCustomerForVoice; score: number }[];
}

export interface ProcessedParse {
  parse: ParseResult;
  resolvedOccurredOn: ResolvedDate & { iso: string };
  resolvedPromiseDate: ResolvedDate | null;
  customerMatch: CustomerMatchResult;
  warnings: string[];
  flaggedFields: string[];
  canSave: boolean;
}

const NUMBER_WORD_PATTERNS: RegExp[] = [
  /\b(ek|aik|do|teen|char|chaar|paanch|panch|che|chay|saat|aath|nau|das|gyarah|barah|terah|chaudah|pandrah|solah|satrah|atharah|unnees|bees|pachees|tees|chalees|pachas|saath|sattar|assi|nabbe|sau|so|hazaar|hazar|lakh|dedh|dhai|saadhe|sadhe|paune|pone|sawa|one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand)\b/i,
  /(ایک|دو|تین|چار|پانچ|چھ|سات|آٹھ|نو|دس|پندرہ|بیس|پچاس|سو|ہزار|لاکھ|ڈیڑھ|ڈھائی|ساڑھے|پونے|سوا)/,
];

/**
 * Extracts integer numeric tokens from a transcript (supports ASCII, Urdu, and Arabic-Indic digits).
 */
export function extractNumericTokens(transcript: string): number[] {
  const ascii = transcript
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));

  const matches = ascii.match(/\b\d[\d,]*\b/g) ?? [];
  const nums: number[] = [];
  for (const m of matches) {
    const cleaned = m.replace(/,/g, "");
    const n = Number.parseInt(cleaned, 10);
    if (Number.isFinite(n)) nums.push(n);
  }
  return nums;
}

export function hasNumberWord(transcript: string): boolean {
  return NUMBER_WORD_PATTERNS.some((re) => re.test(transcript));
}

/**
 * Cross-checks parsed amount_pkr against numeric tokens in the transcript.
 * Rule (Phase 2 Item 5b):
 * - amount must be integer 1..1,000,000
 * - If transcript has numeric tokens and amount_pkr matches none of them
 *   and no number-word was detected, flag "amount".
 */
export function checkAmountConsistency(
  transcript: string,
  amountPkr: number | null
): { valid: boolean; flagged: boolean; warning?: string } {
  if (amountPkr === null) {
    return { valid: false, flagged: true, warning: "Amount is missing." };
  }
  if (!Number.isInteger(amountPkr) || amountPkr < 1 || amountPkr > 1_000_000) {
    return {
      valid: false,
      flagged: true,
      warning: "Amount must be between Rs 1 and Rs 1,000,000.",
    };
  }

  const numericTokens = extractNumericTokens(transcript);
  if (
    numericTokens.length > 0 &&
    !numericTokens.includes(amountPkr) &&
    !hasNumberWord(transcript)
  ) {
    return {
      valid: true,
      flagged: true,
      warning: `Amount Rs ${amountPkr} does not match numbers heard in transcript (${numericTokens.join(", ")}). Please verify.`,
    };
  }

  return { valid: true, flagged: false };
}

/**
 * Matches a heard customer_name against known shop customers using lib/names.ts.
 * Returns exactly one of: exact, ambiguous, none, missing.
 */
export function resolveCustomerMatch(
  customerName: string | null,
  knownCustomers: readonly KnownCustomerForVoice[]
): CustomerMatchResult {
  if (!customerName || !customerName.trim()) {
    return { status: "missing", matchedCustomer: null, candidates: [] };
  }

  const normQuery = normalizeName(customerName);
  const scored = matchCustomers(customerName, knownCustomers, 0.72);

  if (scored.length === 0) {
    return { status: "none", matchedCustomer: null, candidates: [] };
  }

  // Check if multiple customers have identical normalized full name or identical first token
  const exactNormMatches = scored.filter(
    (s) =>
      normalizeName(s.customer.name) === normQuery ||
      (s.customer.aliases ?? []).some((a) => normalizeName(a) === normQuery)
  );

  if (exactNormMatches.length === 1) {
    return {
      status: "exact",
      matchedCustomer: exactNormMatches[0].customer,
      candidates: scored.slice(0, 5),
    };
  }

  if (exactNormMatches.length > 1) {
    return {
      status: "ambiguous",
      matchedCustomer: null,
      candidates: exactNormMatches.slice(0, 5),
    };
  }

  // Single strong match vs close runner-up ambiguity
  const top = scored[0];
  const second = scored[1];

  if (top.score >= 0.85 && (!second || top.score - second.score >= 0.08)) {
    return {
      status: "exact",
      matchedCustomer: top.customer,
      candidates: scored.slice(0, 5),
    };
  }

  // Multiple plausible candidates (e.g. "Ali" matching "Ali Hassan" and "Ali Raza")
  return {
    status: "ambiguous",
    matchedCustomer: null,
    candidates: scored.slice(0, 5),
  };
}

/**
 * Server-side post-processing of a validated ParseResult (pure, deterministic with `now`).
 */
export function processVoiceParse(
  parse: ParseResult,
  knownCustomers: readonly KnownCustomerForVoice[],
  now: Date = new Date()
): ProcessedParse {
  const today = todayKarachi(now);
  const warnings: string[] = [];
  const flaggedSet = new Set<string>(parse.needs_review_fields);

  // 1. Resolve occurred_on (defaults to today when kind='none')
  const occurredResolved =
    parse.occurred_on.kind === "none"
      ? { iso: today, flagged: false }
      : resolveDateExpr(parse.occurred_on, now, { direction: "past" });

  const finalOccurredOn: ResolvedDate & { iso: string } = {
    iso: occurredResolved.iso ?? today,
    flagged: occurredResolved.flagged,
    reason: occurredResolved.reason,
  };

  if (finalOccurredOn.flagged) {
    flaggedSet.add("date");
    warnings.push(
      finalOccurredOn.reason === "occurred_on_in_future"
        ? "Entry date appears to be in the future; please check."
        : "Entry date was unclear or out of range; defaulted to today."
    );
  }

  // 2. Resolve optional promise date
  let resolvedPromiseDate: ResolvedDate | null = null;
  if (parse.promise) {
    resolvedPromiseDate = resolveDateExpr(parse.promise.expr, now, {
      direction: "future",
    });
    if (resolvedPromiseDate.flagged) {
      flaggedSet.add("promise");
      warnings.push(
        resolvedPromiseDate.reason === "promise_beyond_180_days"
          ? "Promised date is more than 180 days away; please verify."
          : resolvedPromiseDate.reason === "promise_in_past"
            ? "Promised date is in the past; please verify."
            : "Promised date was unclear; please pick a date."
      );
    }
  }

  // 3. Amount validation & cross-check
  const amountCheck = checkAmountConsistency(parse.transcript, parse.amount_pkr);
  if (amountCheck.flagged) {
    flaggedSet.add("amount");
    if (amountCheck.warning && parse.intent !== "query" && parse.intent !== "set_promise") {
      warnings.push(amountCheck.warning);
    }
  }

  // 4. Customer fuzzy match
  const customerMatch = resolveCustomerMatch(parse.customer_name, knownCustomers);
  if (customerMatch.status === "ambiguous") {
    flaggedSet.add("customer");
    warnings.push(
      `Multiple customers match "${parse.customer_name}". Please select the right customer.`
    );
  } else if (customerMatch.status === "none") {
    flaggedSet.add("customer");
    warnings.push(
      `No existing customer matches "${parse.customer_name}". Select one or create a new customer.`
    );
  } else if (customerMatch.status === "missing") {
    flaggedSet.add("customer");
    if (parse.intent === "add_credit" || parse.intent === "add_payment") {
      warnings.push("Customer name is missing. Please pick a customer.");
    }
  }

  // 5. Low confidence flags
  if (parse.confidence.customer < 0.7) flaggedSet.add("customer");
  if (parse.confidence.amount < 0.7) flaggedSet.add("amount");
  if (parse.confidence.date < 0.7) flaggedSet.add("date");
  if (parse.confidence.intent < 0.7) flaggedSet.add("intent");

  const isSaveableIntent =
    parse.intent === "add_credit" || parse.intent === "add_payment";
  const canSave =
    isSaveableIntent &&
    customerMatch.status === "exact" &&
    amountCheck.valid &&
    Boolean(finalOccurredOn.iso);

  return {
    parse,
    resolvedOccurredOn: finalOccurredOn,
    resolvedPromiseDate,
    customerMatch,
    warnings,
    flaggedFields: Array.from(flaggedSet),
    canSave,
  };
}
