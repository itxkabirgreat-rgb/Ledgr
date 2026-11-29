import { diffDays, todayKarachi, toIsoDateKarachi } from "./dates";

/**
 * Promise state derivation and FIFO payment allocation.
 *
 * Canonical Business Rules (Section 7):
 * - Stored status: 'open' | 'kept' | 'partial' | 'void'
 * - Derived display state:
 *     - 'void'         if status === 'void'
 *     - 'kept_on_time' if status === 'kept' && resolved_date <= promised_date
 *     - 'kept_late'    if status === 'kept' && resolved_date > promised_date
 *     - 'broken'       if (status === 'open' || status === 'partial') && today > promised_date
 *     - 'partial'      if status === 'partial' && today <= promised_date
 *     - 'open'         if status === 'open' && today <= promised_date
 * - FIFO allocation: payments are allocated FIFO to the oldest open or partial
 *   promises of that customer; amounts cascade across promises.
 */

export type StoredPromiseStatus = "open" | "kept" | "partial" | "void";
export type DerivedPromiseState =
  | "kept_on_time"
  | "kept_late"
  | "partial"
  | "open"
  | "broken"
  | "void";

export interface PromiseRecord {
  id: string;
  entry_id: string;
  promised_date: string; // YYYY-MM-DD
  promised_amount_pkr: number;
  status: StoredPromiseStatus;
  resolved_by_entry_id: string | null;
  resolved_at: string | Date | null;
  created_at?: string | Date;
}

export interface PaymentForAllocation {
  id: string;
  amount_pkr: number;
  occurred_on: string; // YYYY-MM-DD
  status: "recorded" | "confirmed" | "disputed" | "void";
  created_at?: string | Date;
}

export interface AllocatedPromise {
  id: string;
  promised_amount_pkr: number;
  allocated_pkr: number;
  remaining_pkr: number;
  status: StoredPromiseStatus;
  resolved_by_entry_id: string | null;
  resolved_date: string | null; // YYYY-MM-DD of resolving payment
  display_state: DerivedPromiseState;
}

/**
 * Derives the display state of a single promise at `now` (Asia/Karachi).
 */
export function derivePromiseState(
  promise: Pick<PromiseRecord, "status" | "promised_date" | "resolved_at">,
  now: Date = new Date()
): DerivedPromiseState {
  if (promise.status === "void") return "void";

  const promisedIso = toIsoDateKarachi(promise.promised_date);

  if (promise.status === "kept") {
    if (!promise.resolved_at) return "kept_on_time";
    const resolvedIso = toIsoDateKarachi(promise.resolved_at);
    return diffDays(promisedIso, resolvedIso) <= 0
      ? "kept_on_time"
      : "kept_late";
  }

  const todayIso = todayKarachi(now);
  if (diffDays(promisedIso, todayIso) > 0) {
    return "broken";
  }

  return promise.status === "partial" ? "partial" : "open";
}

function compareByDateThenCreatedThenId(
  aDate: string,
  aCreated: string | Date | undefined,
  aId: string,
  bDate: string,
  bCreated: string | Date | undefined,
  bId: string
): number {
  const dateCmp = aDate.localeCompare(bDate);
  if (dateCmp !== 0) return dateCmp;

  const aTs = aCreated ? new Date(aCreated).getTime() : 0;
  const bTs = bCreated ? new Date(bCreated).getTime() : 0;
  if (aTs !== bTs) return aTs - bTs;

  return aId.localeCompare(bId);
}

/**
 * Allocates all non-void payments FIFO across all non-void promises of a customer.
 * Amounts cascade across promises in order of (promised_date ASC, created_at ASC, id ASC).
 */
export function allocatePaymentsFIFO(
  promises: readonly PromiseRecord[],
  payments: readonly PaymentForAllocation[],
  now: Date = new Date()
): AllocatedPromise[] {
  const activePromises = promises
    .filter((p) => p.status !== "void")
    .slice()
    .sort((a, b) =>
      compareByDateThenCreatedThenId(
        toIsoDateKarachi(a.promised_date),
        a.created_at,
        a.id,
        toIsoDateKarachi(b.promised_date),
        b.created_at,
        b.id
      )
    );

  const voidPromises = promises.filter((p) => p.status === "void");

  const activePayments = payments
    .filter((pay) => pay.status !== "void" && pay.amount_pkr > 0)
    .slice()
    .sort((a, b) =>
      compareByDateThenCreatedThenId(
        toIsoDateKarachi(a.occurred_on),
        a.created_at,
        a.id,
        toIsoDateKarachi(b.occurred_on),
        b.created_at,
        b.id
      )
    );

  // Track allocation state per active promise
  const state = activePromises.map((p) => ({
    promise: p,
    allocated: 0,
    remaining: Math.trunc(p.promised_amount_pkr),
    resolvedByEntryId: null as string | null,
    resolvedDate: null as string | null,
  }));

  let pIdx = 0;
  for (const pay of activePayments) {
    let available = Math.trunc(pay.amount_pkr);
    const payIso = toIsoDateKarachi(pay.occurred_on);

    while (available > 0 && pIdx < state.length) {
      const current = state[pIdx];
      const applied = Math.min(available, current.remaining);
      current.allocated += applied;
      current.remaining -= applied;
      available -= applied;

      if (current.remaining === 0) {
        current.resolvedByEntryId = pay.id;
        current.resolvedDate = payIso;
        pIdx += 1;
      }
    }
  }

  const results: AllocatedPromise[] = state.map((item) => {
    let status: StoredPromiseStatus;
    if (item.remaining === 0) {
      status = "kept";
    } else if (item.allocated > 0) {
      status = "partial";
    } else {
      status = "open";
    }

    const display_state = derivePromiseState(
      {
        status,
        promised_date: item.promise.promised_date,
        resolved_at: item.resolvedDate,
      },
      now
    );

    return {
      id: item.promise.id,
      promised_amount_pkr: Math.trunc(item.promise.promised_amount_pkr),
      allocated_pkr: item.allocated,
      remaining_pkr: item.remaining,
      status,
      resolved_by_entry_id: item.resolvedByEntryId,
      resolved_date: item.resolvedDate,
      display_state,
    };
  });

  for (const vp of voidPromises) {
    results.push({
      id: vp.id,
      promised_amount_pkr: Math.trunc(vp.promised_amount_pkr),
      allocated_pkr: 0,
      remaining_pkr: 0,
      status: "void",
      resolved_by_entry_id: null,
      resolved_date: null,
      display_state: "void",
    });
  }

  return results;
}
