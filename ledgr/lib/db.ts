import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { allocatePaymentsFIFO, type PaymentForAllocation, type PromiseRecord } from "./promises";

let cachedSql: NeonQueryFunction<false, false> | null = null;

/**
 * Returns the singleton Neon HTTP tagged-template SQL client.
 * Always use tagged template interpolation (${param}) so every query is parameterized.
 */
export function getSql(): NeonQueryFunction<false, false> {
  if (!cachedSql) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL environment variable is not set");
    }
    cachedSql = neon(url);
  }
  return cachedSql;
}

/**
 * Re-runs canonical FIFO payment allocation for a single customer within a shop
 * and persists updated promise statuses (`open` | `partial` | `kept`),
 * `resolved_by_entry_id`, and `resolved_at`.
 * Always scoped by `shopId`.
 */
export async function syncCustomerPromises(
  shopId: string,
  customerId: string
): Promise<void> {
  const sql = getSql();

  const promiseRows = (await sql`
    SELECT id, entry_id, promised_date::text AS promised_date, promised_amount_pkr,
           status, resolved_by_entry_id, resolved_at, created_at
    FROM promises
    WHERE shop_id = ${shopId}
      AND customer_id = ${customerId}
      AND status != 'void'
    ORDER BY promised_date ASC, created_at ASC, id ASC
  `) as PromiseRecord[];

  if (promiseRows.length === 0) return;

  const paymentRows = (await sql`
    SELECT id, amount_pkr, occurred_on::text AS occurred_on, status, created_at
    FROM entries
    WHERE shop_id = ${shopId}
      AND customer_id = ${customerId}
      AND type = 'payment'
      AND status != 'void'
    ORDER BY occurred_on ASC, created_at ASC, id ASC
  `) as PaymentForAllocation[];

  const allocated = allocatePaymentsFIFO(promiseRows, paymentRows);

  for (const item of allocated) {
    if (item.status === "void") continue;
    const resolvedAtIso = item.resolved_date
      ? `${item.resolved_date}T12:00:00+05:00`
      : null;

    await sql`
      UPDATE promises
      SET status = ${item.status},
          resolved_by_entry_id = ${item.resolved_by_entry_id},
          resolved_at = ${resolvedAtIso}::timestamptz
      WHERE id = ${item.id}
        AND shop_id = ${shopId}
    `;
  }
}
