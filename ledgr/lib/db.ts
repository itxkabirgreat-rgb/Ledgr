import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import {
  recomputePromises,
  type EntryForRecompute,
  type PromiseRecord,
} from "./promises";
import type { KnownCustomerForVoice } from "./voice/process";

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
 * Fetches up to 300 active customers for a shop (most recently active first)
 * for voice parsing. Strictly scoped by session `shopId`.
 */
export async function getShopCustomersForVoice(
  shopId: string
): Promise<KnownCustomerForVoice[]> {
  const sql = getSql();
  const rows = (await sql`
    SELECT c.id, c.name, c.aliases, c.phone,
           COALESCE(
             SUM(
               CASE
                 WHEN e.status != 'void' AND e.type = 'credit' THEN e.amount_pkr
                 WHEN e.status != 'void' AND e.type = 'payment' THEN -e.amount_pkr
                 ELSE 0
               END
             ),
             0
           )::int AS balance_pkr
    FROM customers c
    LEFT JOIN entries e
      ON e.customer_id = c.id AND e.shop_id = ${shopId}
    WHERE c.shop_id = ${shopId}
      AND c.archived = false
    GROUP BY c.id
    ORDER BY MAX(e.created_at) DESC NULLS LAST, c.created_at DESC
    LIMIT 300
  `) as {
    id: string;
    name: string;
    aliases: string[];
    phone: string | null;
    balance_pkr: number;
  }[];

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    aliases: r.aliases ?? [],
    phone: r.phone,
    balancePkr: Number(r.balance_pkr ?? 0),
  }));
}

/**
 * Re-runs canonical Phase 2 FIFO recomputation (`recomputePromises`) for a single
 * customer within a shop and persists updated `paid_pkr`, `status`,
 * `resolved_by_entry_id`, and `resolved_at` in one batched Neon HTTP transaction.
 * Always scoped by `shopId`.
 */
export async function syncCustomerPromises(
  shopId: string,
  customerId: string,
  now: Date = new Date()
): Promise<void> {
  const sql = getSql();

  const [rawPromises, rawEntries] = await Promise.all([
    sql`
      SELECT id, entry_id, promised_date::text AS promised_date, promised_amount_pkr,
             paid_pkr, status, resolved_by_entry_id, resolved_at, created_at
      FROM promises
      WHERE shop_id = ${shopId}
        AND customer_id = ${customerId}
      ORDER BY promised_date ASC, created_at ASC, id ASC
    `,
    sql`
      SELECT id, type, amount_pkr, occurred_on::text AS occurred_on, status, created_at
      FROM entries
      WHERE shop_id = ${shopId}
        AND customer_id = ${customerId}
      ORDER BY occurred_on ASC, created_at ASC, id ASC
    `,
  ]);

  const promiseRows = rawPromises as PromiseRecord[];
  if (promiseRows.length === 0) return;

  const entryRows = rawEntries as EntryForRecompute[];
  const recomputed = recomputePromises(promiseRows, entryRows, now);

  // Batch all promise updates atomically via Neon HTTP transaction
  // VERIFY: Neon HTTP sql.transaction() takes an array of tagged-template queries
  // (https://neon.com/docs/serverless/serverless-driver)
  const updates = recomputed.map((item) => {
    const resolvedAtIso = item.resolved_at
      ? `${item.resolved_at}T12:00:00+05:00`
      : null;

    return sql`
      UPDATE promises
      SET paid_pkr = ${item.paid_pkr},
          status = ${item.status},
          resolved_by_entry_id = ${item.resolved_by_entry_id},
          resolved_at = ${resolvedAtIso}::timestamptz
      WHERE id = ${item.id}
        AND shop_id = ${shopId}
    `;
  });

  if (updates.length > 0) {
    await sql.transaction(updates);
  }
}
