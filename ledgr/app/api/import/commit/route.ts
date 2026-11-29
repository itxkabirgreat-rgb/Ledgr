import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getSession } from "@/lib/auth";
import { getSql, syncCustomerPromises } from "@/lib/db";
import { importCommitRequestSchema } from "@/lib/import";
import { normalizeName } from "@/lib/names";

/**
 * Commits confirmed bahi-khata import rows in ONE atomic Neon HTTP transaction.
 * - Creates any new customers referenced by rows
 * - Inserts entries with source='import', status='recorded', and per-row client_request_id
 *   (ON CONFLICT DO NOTHING on (shop_id, client_request_id) so retries are idempotent)
 * - Imported entries NEVER create promises
 * - Recomputes promises for all affected customers afterward
 */
export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = importCommitRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid import rows" },
        { status: 400 }
      );
    }

    const rows = parsed.data.rows;
    const sql = getSql();

    // Verify all referenced existing customerIds belong to this shop (IDOR protection)
    const referencedIds = Array.from(
      new Set(rows.map((r) => r.customerId).filter((id): id is string => Boolean(id)))
    );

    if (referencedIds.length > 0) {
      const existingCheck = (await sql`
        SELECT id FROM customers
        WHERE shop_id = ${session.shopId}
          AND id = ANY(${referencedIds}::uuid[])
      `) as { id: string }[];

      if (existingCheck.length !== referencedIds.length) {
        return NextResponse.json(
          { error: "One or more selected customers do not belong to your shop." },
          { status: 404 }
        );
      }
    }

    // Pre-generate UUIDs for any new customers (deduplicated by normalized name within this batch)
    const newCustomerIdByNormName = new Map<string, { id: string; name: string }>();
    const resolvedCustomerIds = new Map<number, string>();

    rows.forEach((row, idx) => {
      if (row.customerId) {
        resolvedCustomerIds.set(idx, row.customerId);
        return;
      }
      const norm = normalizeName(row.customerName) || row.customerName.toLowerCase();
      let entry = newCustomerIdByNormName.get(norm);
      if (!entry) {
        entry = { id: randomUUID(), name: row.customerName.trim() };
        newCustomerIdByNormName.set(norm, entry);
      }
      resolvedCustomerIds.set(idx, entry.id);
    });

    // Build single atomic transaction batch: new customers first, then all imported entries
    const txQueries = [];

    for (const nc of newCustomerIdByNormName.values()) {
      txQueries.push(sql`
        INSERT INTO customers (id, shop_id, name, aliases, relationship, notes)
        VALUES (${nc.id}::uuid, ${session.shopId}, ${nc.name}, '{}'::text[], 'regular', 'Imported from bahi-khata')
      `);
    }

    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const custId = resolvedCustomerIds.get(i)!;
      txQueries.push(sql`
        INSERT INTO entries (
          shop_id, customer_id, type, amount_pkr, items, note,
          occurred_on, source, status, client_request_id
        )
        VALUES (
          ${session.shopId}, ${custId}::uuid, ${r.type}, ${r.amountPkr}, '[]'::jsonb, ${r.note},
          ${r.occurredOn}::date, 'import', 'recorded', ${r.clientRequestId}::uuid
        )
        ON CONFLICT (shop_id, client_request_id) WHERE client_request_id IS NOT NULL
        DO NOTHING
      `);
    }

    await sql.transaction(txQueries);

    // Recompute FIFO promises for every affected customer
    const affectedCustomerIds = Array.from(new Set(resolvedCustomerIds.values()));
    for (const custId of affectedCustomerIds) {
      await syncCustomerPromises(session.shopId, custId);
    }

    return NextResponse.json(
      {
        ok: true,
        importedCount: rows.length,
        createdCustomersCount: newCustomerIdByNormName.size,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/import/commit error:", err);
    return NextResponse.json(
      { error: "Could not commit imported rows. Zero rows were saved." },
      { status: 500 }
    );
  }
}
