import { computeBalance, type BalanceEntry } from "./balance";
import { computeAging, type AgingEntry } from "./aging";
import { addDays, diffDays, todayKarachi, toIsoDateKarachi } from "./dates";
import type { PromiseRecord } from "./promises";

/**
 * F2 Counter Advisor ("Should I give udhaar?")
 * Pure, deterministic scoring module with ALL weights as named constants.
 */

export const SCORING_WEIGHTS = {
  BASE_SCORE: 100,
  NEW_CUSTOMER_MIN_CREDITS: 3,

  AGING_DIVISOR: 2,
  AGING_MAX_PENALTY: 30,

  PROMISE_WINDOW_DAYS: 90,
  PROMISE_MIN_DUE: 3,
  PROMISE_MAX_PENALTY: 30,

  DISPUTE_WINDOW_DAYS: 90,
  DISPUTE_PENALTY_PER_ITEM: 5,
  DISPUTE_MAX_PENALTY: 15,

  TYPICAL_CREDIT_WINDOW_DAYS: 180,
  BALANCE_RATIO_MULTIPLIER: 10,
  BALANCE_MAX_PENALTY: 25,

  SLOW_PAY_WINDOW_DAYS: 180,
  SLOW_PAY_FREE_DAYS: 14,
  SLOW_PAY_DIVISOR: 2,
  SLOW_PAY_MAX_PENALTY: 20,

  GREEN_MIN_SCORE: 75,
  AMBER_MIN_SCORE: 50,

  GREEN_LIMIT_MULTIPLIER: 1.5,
  AMBER_LIMIT_MULTIPLIER: 0.75,
  RED_LIMIT_MULTIPLIER: 0,
} as const;

export type AdvisorBand = "new" | "green" | "amber" | "red";

export interface AdvisorFactor {
  key: "aging" | "promises" | "disputes" | "balance" | "slow_pay" | "new_customer";
  label: string;
  penalty: number;
  detail: string;
}

export interface CustomerAdvisorScore {
  band: AdvisorBand;
  score: number;
  limit_total: number;
  remaining_credit: number;
  balance_pkr: number;
  oldest_unpaid_days: number;
  avg_days_to_pay: number;
  due_promises_90d: number;
  kept_on_time_90d: number;
  disputes_90d: number;
  typical_monthly_credit: number;
  lifetime_credit_count: number;
  factors: AdvisorFactor[];
  warn: boolean;
}

export type ScoringEntry = BalanceEntry & AgingEntry;

/**
 * Computes amount-weighted average days to pay over FIFO-matched PAID chunks
 * whose payment occurred in the last 180 days.
 */
function computeAvgDaysToPay180d(
  entries: readonly ScoringEntry[],
  todayIso: string
): number {
  const cutoffIso = addDays(todayIso, -SCORING_WEIGHTS.SLOW_PAY_WINDOW_DAYS);
  const active = entries.filter((e) => e.status !== "void" && e.amount_pkr > 0);

  const credits = active
    .filter((e) => e.type === "credit")
    .map((e) => ({
      id: e.id,
      occurred_on: toIsoDateKarachi(e.occurred_on),
      remaining: Math.trunc(e.amount_pkr),
      ts: e.created_at ? new Date(e.created_at).getTime() : 0,
    }))
    .sort(
      (a, b) =>
        a.occurred_on.localeCompare(b.occurred_on) ||
        a.ts - b.ts ||
        a.id.localeCompare(b.id)
    );

  const payments = active
    .filter((e) => e.type === "payment")
    .map((e) => ({
      id: e.id,
      occurred_on: toIsoDateKarachi(e.occurred_on),
      amount: Math.trunc(e.amount_pkr),
      ts: e.created_at ? new Date(e.created_at).getTime() : 0,
    }))
    .sort(
      (a, b) =>
        a.occurred_on.localeCompare(b.occurred_on) ||
        a.ts - b.ts ||
        a.id.localeCompare(b.id)
    );

  let weightedDaysSum = 0;
  let totalPaidWeight = 0;
  let cIdx = 0;

  for (const pay of payments) {
    let available = pay.amount;
    const inWindow = diffDays(cutoffIso, pay.occurred_on) >= 0;

    while (available > 0 && cIdx < credits.length) {
      const credit = credits[cIdx];
      const applied = Math.min(available, credit.remaining);
      credit.remaining -= applied;
      available -= applied;

      if (inWindow && applied > 0) {
        const days = Math.max(0, diffDays(credit.occurred_on, pay.occurred_on));
        weightedDaysSum += applied * days;
        totalPaidWeight += applied;
      }

      if (credit.remaining === 0) {
        cIdx += 1;
      }
    }
  }

  if (totalPaidWeight === 0) return 0;
  return weightedDaysSum / totalPaidWeight;
}

/**
 * Computes typical monthly credit = average credit per ACTIVE month (month with >=1 credit)
 * over the last 6 months (180 days). Returns 0 if no credits in last 180 days.
 */
function computeTypicalMonthlyCredit(
  entries: readonly ScoringEntry[],
  todayIso: string
): number {
  const cutoffIso = addDays(todayIso, -SCORING_WEIGHTS.TYPICAL_CREDIT_WINDOW_DAYS);
  const byMonth = new Map<string, number>();

  for (const e of entries) {
    if (e.status === "void" || e.type !== "credit" || e.amount_pkr <= 0) continue;
    const occ = toIsoDateKarachi(e.occurred_on);
    if (diffDays(cutoffIso, occ) < 0) continue;
    const monthKey = occ.slice(0, 7); // YYYY-MM
    byMonth.set(monthKey, (byMonth.get(monthKey) ?? 0) + Math.trunc(e.amount_pkr));
  }

  if (byMonth.size === 0) return 0;
  let total = 0;
  for (const sum of byMonth.values()) total += sum;
  return total / byMonth.size;
}

/**
 * Computes the complete, transparent Counter Advisor score and credit limit.
 */
export function computeCustomerScore(options: {
  entries: readonly ScoringEntry[];
  promises: readonly PromiseRecord[];
  defaultTrialLimitPkr: number;
  requestedAmountPkr?: number;
  now?: Date;
}): CustomerAdvisorScore {
  const now = options.now ?? new Date();
  const todayIso = todayKarachi(now);
  const activeEntries = options.entries.filter((e) => e.status !== "void");

  const lifetimeCredits = activeEntries.filter((e) => e.type === "credit");
  const lifetimeCreditCount = lifetimeCredits.length;
  const balance = computeBalance(activeEntries);
  const aging = computeAging(activeEntries, now);
  const oldestUnpaidDays = aging.oldestUnpaidDays ?? 0;
  const avgDaysToPay = computeAvgDaysToPay180d(activeEntries, todayIso);
  const typicalMonthlyCredit = computeTypicalMonthlyCredit(activeEntries, todayIso);

  const cutoff90 = addDays(todayIso, -SCORING_WEIGHTS.PROMISE_WINDOW_DAYS);

  // Due promises in last 90 days: non-void, promised_date < today and >= today-90
  let duePromises90d = 0;
  let keptOnTime90d = 0;
  for (const p of options.promises) {
    if (p.status === "void") continue;
    const pDate = toIsoDateKarachi(p.promised_date);
    if (diffDays(pDate, todayIso) > 0 && diffDays(cutoff90, pDate) >= 0) {
      duePromises90d += 1;
      if (p.status === "kept") {
        const resDate = p.resolved_at ? toIsoDateKarachi(p.resolved_at) : pDate;
        if (diffDays(pDate, resDate) <= 0) {
          keptOnTime90d += 1;
        }
      }
    }
  }

  // Disputes in last 90 days
  let disputes90d = 0;
  for (const e of activeEntries) {
    if (e.status !== "disputed") continue;
    const occ = toIsoDateKarachi(e.occurred_on);
    if (diffDays(cutoff90, occ) >= 0) {
      disputes90d += 1;
    }
  }

  const agingPenalty = Math.min(
    SCORING_WEIGHTS.AGING_MAX_PENALTY,
    oldestUnpaidDays / SCORING_WEIGHTS.AGING_DIVISOR
  );

  const promisePenalty =
    duePromises90d >= SCORING_WEIGHTS.PROMISE_MIN_DUE
      ? (1 - keptOnTime90d / duePromises90d) * SCORING_WEIGHTS.PROMISE_MAX_PENALTY
      : 0;

  const disputePenalty = Math.min(
    SCORING_WEIGHTS.DISPUTE_MAX_PENALTY,
    disputes90d * SCORING_WEIGHTS.DISPUTE_PENALTY_PER_ITEM
  );

  const balancePenalty =
    typicalMonthlyCredit > 0
      ? Math.min(
          SCORING_WEIGHTS.BALANCE_MAX_PENALTY,
          Math.max(0, balance / typicalMonthlyCredit - 1) *
            SCORING_WEIGHTS.BALANCE_RATIO_MULTIPLIER
        )
      : 0;

  const slowPayPenalty = Math.min(
    SCORING_WEIGHTS.SLOW_PAY_MAX_PENALTY,
    Math.max(0, avgDaysToPay - SCORING_WEIGHTS.SLOW_PAY_FREE_DAYS) /
      SCORING_WEIGHTS.SLOW_PAY_DIVISOR
  );

  const rawScore =
    SCORING_WEIGHTS.BASE_SCORE -
    agingPenalty -
    promisePenalty -
    disputePenalty -
    balancePenalty -
    slowPayPenalty;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  const isNew = lifetimeCreditCount < SCORING_WEIGHTS.NEW_CUSTOMER_MIN_CREDITS;
  let band: AdvisorBand;
  let limitTotal: number;

  if (isNew) {
    band = "new";
    limitTotal = Math.max(0, Math.round(options.defaultTrialLimitPkr));
  } else if (score >= SCORING_WEIGHTS.GREEN_MIN_SCORE) {
    band = "green";
    limitTotal = Math.round(
      typicalMonthlyCredit * SCORING_WEIGHTS.GREEN_LIMIT_MULTIPLIER
    );
  } else if (score >= SCORING_WEIGHTS.AMBER_MIN_SCORE) {
    band = "amber";
    limitTotal = Math.round(
      typicalMonthlyCredit * SCORING_WEIGHTS.AMBER_LIMIT_MULTIPLIER
    );
  } else {
    band = "red";
    limitTotal = 0;
  }

  const remainingCredit = Math.max(0, limitTotal - balance);
  const requested = Math.max(0, Math.round(options.requestedAmountPkr ?? 0));
  const warn = requested > 0 ? requested > remainingCredit : band === "red";

  const factors: AdvisorFactor[] = [];
  if (isNew) {
    factors.push({
      key: "new_customer",
      label: "New customer trial limit",
      penalty: 0,
      detail: `${lifetimeCreditCount} lifetime credits (fewer than 3); trial limit Rs ${limitTotal.toLocaleString("en-PK")}.`,
    });
  }
  if (agingPenalty > 0) {
    factors.push({
      key: "aging",
      label: "Unpaid credit age",
      penalty: Math.round(agingPenalty * 10) / 10,
      detail: `Oldest unpaid credit is ${oldestUnpaidDays} days old.`,
    });
  }
  if (promisePenalty > 0) {
    factors.push({
      key: "promises",
      label: "Promise reliability (90d)",
      penalty: Math.round(promisePenalty * 10) / 10,
      detail: `${keptOnTime90d} of ${duePromises90d} due promises kept on time.`,
    });
  }
  if (disputePenalty > 0) {
    factors.push({
      key: "disputes",
      label: "Recent disputes (90d)",
      penalty: Math.round(disputePenalty * 10) / 10,
      detail: `${disputes90d} disputed ${disputes90d === 1 ? "entry" : "entries"} in the last 90 days.`,
    });
  }
  if (balancePenalty > 0) {
    factors.push({
      key: "balance",
      label: "High balance vs monthly average",
      penalty: Math.round(balancePenalty * 10) / 10,
      detail: `Balance Rs ${balance.toLocaleString("en-PK")} vs typical monthly credit Rs ${Math.round(typicalMonthlyCredit).toLocaleString("en-PK")}.`,
    });
  }
  if (slowPayPenalty > 0) {
    factors.push({
      key: "slow_pay",
      label: "Average repayment speed",
      penalty: Math.round(slowPayPenalty * 10) / 10,
      detail: `Average ${Math.round(avgDaysToPay)} days to pay (180d).`,
    });
  }

  return {
    band,
    score,
    limit_total: limitTotal,
    remaining_credit: remainingCredit,
    balance_pkr: balance,
    oldest_unpaid_days: oldestUnpaidDays,
    avg_days_to_pay: Math.round(avgDaysToPay * 10) / 10,
    due_promises_90d: duePromises90d,
    kept_on_time_90d: keptOnTime90d,
    disputes_90d: disputes90d,
    typical_monthly_credit: Math.round(typicalMonthlyCredit),
    lifetime_credit_count: lifetimeCreditCount,
    factors,
    warn,
  };
}

/**
 * Post-check for Gemini advisor sentence: every number appearing in the sentence
 * MUST come from the verified facts. Otherwise reject and use deterministic sentence.
 */
export function verifySentenceNumbersAgainstFacts(
  sentence: string,
  allowedNumbers: readonly number[]
): boolean {
  const ascii = sentence
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
  const matches = ascii.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  const allowedSet = new Set(allowedNumbers.map((n) => Math.round(n)));

  for (const m of matches) {
    const val = Math.round(Number(m.replace(/,/g, "")));
    if (!allowedSet.has(val)) {
      return false;
    }
  }
  return true;
}

export function buildDeterministicAdvisorSentence(
  result: CustomerAdvisorScore,
  lang: "en" | "ur"
): string {
  const rem = result.remaining_credit.toLocaleString("en-PK");
  const lim = result.limit_total.toLocaleString("en-PK");

  if (lang === "ur") {
    if (result.band === "new") {
      return `نیا گاہک ہے: ابتدائی حد روپے ${lim} میں سے روپے ${rem} باقی ہیں۔`;
    }
    if (result.band === "green") {
      return `ریکارڈ بہتر ہے (اسکور ${result.score}): روپے ${rem} تک مزید ادھار محفوظ ہے۔`;
    }
    if (result.band === "amber") {
      return `احتیاط کریں (اسکور ${result.score}): بقیہ محفوظ حد روپے ${rem} ہے۔`;
    }
    return `زیادہ خطرہ (اسکور ${result.score}): پرانا حساب کلیئر ہونے تک نیا ادھار نہ دیں۔`;
  }

  if (result.band === "new") {
    return `New customer trial limit: Rs ${rem} remaining out of Rs ${lim}.`;
  }
  if (result.band === "green") {
    return `Good shop history (score ${result.score}): up to Rs ${rem} remaining within suggested limit.`;
  }
  if (result.band === "amber") {
    return `Proceed with caution (score ${result.score}): Rs ${rem} remaining within suggested limit.`;
  }
  return `High risk (score ${result.score}): suggested remaining credit is Rs 0 until overdue balances are cleared.`;
}
