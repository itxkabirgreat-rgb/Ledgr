import { diffDays, todayKarachi, toIsoDateKarachi } from "./dates";

/**
 * Promise state derivation and FIFO payment allocation.
 *
 * Canonical Business Rules (Section 7 + Phase 2 Item 8):
 * - Stored status: 'open' | 'kept' | 'partial' | 'void'
 * - Derived display state:
 *     - 'void'         if status === 'void'
 *     - 'kept_on_time' if status === 'kept' && resolved_date <= promised_date
 *     - 'kept_late'    if status === 'kept' && resolved_date > promised_date
 *     - 'broken'       if (status === 'open' || status === 'partial') && today > promised_date
 *     - 'partial'      if status === 'partial' && today <= promised_date
 *     - 'open'         if status === 'open' && today <= promised_date
 * - recomputePromises(promises, entries, now):
 *     Payments (non-void, ordered by occurred_on then created_at) are allocated FIFO
 *     (oldest promise by promised_date, then created_at) ONLY to promises whose
 *     source entry occurred_on <= payment.occurred_on. paid_pkr accumulates; cascades
 *     across promises; status becomes kept / partial / open / void.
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
  paid_pkr?: number;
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

export interface EntryForRecompute {
  id: string;
  type: "credit" | "payment";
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

export interface RecomputedPromise {
  id: string;
  entry_id: string;
  promised_date: string;
  promised_amount_pkr: number;
  paid_pkr: number;
  remaining_pkr: number;
  status: StoredPromiseStatus;
  resolved_by_entry_id: string | null;
  resolved_at: string | null; // YYYY-MM-DD of completing payment (or null)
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
 * Phase 2 canonical pure recomputation:
 * Allocates non-void payments FIFO to oldest promises whose source entry
 * occurred_on <= payment.occurred_on. Accumulates paid_pkr, cascades across
 * promises, and marks promises void when their source entry is void.
 */
export function recomputePromises(
  promises: readonly PromiseRecord[],
  entries: readonly EntryForRecompute[],
  now: Date = new Date()
): RecomputedPromise[] {
  const entryById = new Map<string, EntryForRecompute>();
  for (const e of entries) {
    entryById.set(e.id, e);
  }

  const voidList: PromiseRecord[] = [];
  const activeList: {
    promise: PromiseRecord;
    sourceOccurredOn: string;
    paid: number;
    promised: number;
    resolvedByEntryId: string | null;
    resolvedDate: string | null;
  }[] = [];

  for (const p of promises) {
    const sourceEntry = entryById.get(p.entry_id);
    if (p.status === "void" || (sourceEntry && sourceEntry.status === "void")) {
      voidList.push(p);
      continue;
    }

    const sourceOccurredOn = sourceEntry
      ? toIsoDateKarachi(sourceEntry.occurred_on)
      : "0000-01-01";

    activeList.push({
      promise: p,
      sourceOccurredOn,
      paid: 0,
      promised: Math.trunc(p.promised_amount_pkr),
      resolvedByEntryId: null,
      resolvedDate: null,
    });
  }

  // Sort active promises FIFO: promised_date ASC, created_at ASC, id ASC
  activeList.sort((a, b) =>
    compareByDateThenCreatedThenId(
      toIsoDateKarachi(a.promise.promised_date),
      a.promise.created_at,
      a.promise.id,
      toIsoDateKarachi(b.promise.promised_date),
      b.promise.created_at,
      b.promise.id
    )
  );

  // Non-void payments ordered by occurred_on ASC, created_at ASC, id ASC
  const payments = entries
    .filter((e) => e.type === "payment" && e.status !== "void" && e.amount_pkr > 0)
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

  for (const pay of payments) {
    let available = Math.trunc(pay.amount_pkr);
    const payDate = toIsoDateKarachi(pay.occurred_on);

    for (const item of activeList) {
      if (available <= 0) break;
      const remaining = item.promised - item.paid;
      if (remaining <= 0) continue;

      // Only allocate to promises whose source entry occurred_on <= payment.occurred_on
      if (item.sourceOccurredOn.localeCompare(payDate) > 0) {
        continue;
      }

      const applied = Math.min(available, remaining);
      item.paid += applied;
      available -= applied;

      if (item.paid >= item.promised) {
        item.resolvedByEntryId = pay.id;
        item.resolvedDate = payDate;
      }
    }
  }

  const results: RecomputedPromise[] = activeList.map((item) => {
    const remaining = Math.max(0, item.promised - item.paid);
    let status: StoredPromiseStatus;
    if (item.paid >= item.promised) {
      status = "kept";
    } else if (item.paid > 0) {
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
      entry_id: item.promise.entry_id,
      promised_date: toIsoDateKarachi(item.promise.promised_date),
      promised_amount_pkr: item.promised,
      paid_pkr: item.paid,
      remaining_pkr: remaining,
      status,
      resolved_by_entry_id: item.resolvedByEntryId,
      resolved_at: item.resolvedDate,
      display_state,
    };
  });

  for (const vp of voidList) {
    results.push({
      id: vp.id,
      entry_id: vp.entry_id,
      promised_date: toIsoDateKarachi(vp.promised_date),
      promised_amount_pkr: Math.trunc(vp.promised_amount_pkr),
      paid_pkr: 0,
      remaining_pkr: 0,
      status: "void",
      resolved_by_entry_id: null,
      resolved_at: null,
      display_state: "void",
    });
  }

  return results;
}

/**
 * Phase 1 compatible FIFO allocator (preserved so existing callers and tests keep working).
 */
export function allocatePaymentsFIFO(
  promises: readonly PromiseRecord[],
  payments: readonly PaymentForAllocation[],
  now: Date = new Date()
): AllocatedPromise[] {
  const entries: EntryForRecompute[] = payments.map((p) => ({
    id: p.id,
    type: "payment",
    amount_pkr: p.amount_pkr,
    occurred_on: p.occurred_on,
    status: p.status,
    created_at: p.created_at,
  }));

  const recomputed = recomputePromises(promises, entries, now);
  return recomputed.map((r) => ({
    id: r.id,
    promised_amount_pkr: r.promised_amount_pkr,
    allocated_pkr: r.paid_pkr,
    remaining_pkr: r.remaining_pkr,
    status: r.status,
    resolved_by_entry_id: r.resolved_by_entry_id,
    resolved_date: r.resolved_at,
    display_state: r.display_state,
  }));
}
