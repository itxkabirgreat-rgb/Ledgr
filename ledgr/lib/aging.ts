import { diffDays, todayKarachi, toIsoDateKarachi } from "./dates";
import type { EntryStatus, EntryType } from "./balance";

/**
 * FIFO credit aging.
 * Rule (Section 7): Payments are matched FIFO to the oldest credits;
 * oldest_unpaid_days is measured from the oldest credit still unpaid to today (Asia/Karachi).
 */

export interface AgingEntry {
  id: string;
  type: EntryType;
  amount_pkr: number;
  occurred_on: string; // YYYY-MM-DD
  status: EntryStatus;
  created_at?: string | Date;
}

export type AgingBucket = "paid" | "current" | "1-7d" | "8-30d" | "31-60d" | "60+d";

export interface AgingSummary {
  unpaidAmountPkr: number;
  oldestUnpaidDate: string | null;
  oldestUnpaidDays: number | null;
  bucket: AgingBucket;
}

export function computeAging(
  entries: readonly AgingEntry[],
  now: Date = new Date()
): AgingSummary {
  const active = entries.filter((e) => e.status !== "void" && e.amount_pkr > 0);

  const credits = active
    .filter((e) => e.type === "credit")
    .map((e) => ({
      id: e.id,
      occurred_on: toIsoDateKarachi(e.occurred_on),
      remaining: Math.trunc(e.amount_pkr),
      createdTs: e.created_at ? new Date(e.created_at).getTime() : 0,
    }))
    .sort((a, b) => {
      const d = a.occurred_on.localeCompare(b.occurred_on);
      if (d !== 0) return d;
      if (a.createdTs !== b.createdTs) return a.createdTs - b.createdTs;
      return a.id.localeCompare(b.id);
    });

  let totalPayments = 0;
  for (const e of active) {
    if (e.type === "payment") {
      totalPayments += Math.trunc(e.amount_pkr);
    }
  }

  // Apply payments FIFO to oldest credits
  for (const credit of credits) {
    if (totalPayments <= 0) break;
    const applied = Math.min(totalPayments, credit.remaining);
    credit.remaining -= applied;
    totalPayments -= applied;
  }

  const unpaidCredits = credits.filter((c) => c.remaining > 0);
  if (unpaidCredits.length === 0) {
    return {
      unpaidAmountPkr: 0,
      oldestUnpaidDate: null,
      oldestUnpaidDays: null,
      bucket: "paid",
    };
  }

  const unpaidAmountPkr = unpaidCredits.reduce((sum, c) => sum + c.remaining, 0);
  const oldestUnpaidDate = unpaidCredits[0].occurred_on;
  const todayIso = todayKarachi(now);
  const rawDays = diffDays(oldestUnpaidDate, todayIso);
  const oldestUnpaidDays = Math.max(0, rawDays);

  let bucket: AgingBucket;
  if (oldestUnpaidDays === 0) bucket = "current";
  else if (oldestUnpaidDays <= 7) bucket = "1-7d";
  else if (oldestUnpaidDays <= 30) bucket = "8-30d";
  else if (oldestUnpaidDays <= 60) bucket = "31-60d";
  else bucket = "60+d";

  return {
    unpaidAmountPkr,
    oldestUnpaidDate,
    oldestUnpaidDays,
    bucket,
  };
}
