import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSql, syncCustomerPromises } from "@/lib/db";
import { uuidSchema } from "@/lib/schemas";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Voids an entry (never hard-deleted, preserving audit trail).
 * Scoped strictly to session.shopId.
 * - Voids any promise directly attached to this entry.
 * - Expires any pending confirmation link for this entry.
 * - Re-runs FIFO promise recomputation for the customer.
 */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    }

    const sql = getSql();
    const existing = (await sql`
      SELECT id, customer_id, type, status
      FROM entries
      WHERE id = ${id} AND shop_id = ${session.shopId}
      LIMIT 1
    `) as {
      id: string;
      customer_id: string;
      type: "credit" | "payment";
      status: string;
    }[];

    const entry = existing[0];
    if (!entry) {
      return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    }

    if (entry.status === "void") {
      return NextResponse.json({ ok: true, alreadyVoid: true });
    }

    await sql.transaction([
      sql`
        UPDATE entries
        SET status = 'void', voided_at = now()
        WHERE id = ${id} AND shop_id = ${session.shopId}
      `,
      sql`
        UPDATE promises
        SET status = 'void', paid_pkr = 0, resolved_by_entry_id = NULL, resolved_at = NULL
        WHERE entry_id = ${id} AND shop_id = ${session.shopId}
      `,
      sql`
        UPDATE confirmations
        SET status = 'expired'
        WHERE entry_id = ${id} AND shop_id = ${session.shopId} AND status = 'pending'
      `,
    ]);

    // Recompute FIFO promise statuses for this customer
    await syncCustomerPromises(session.shopId, entry.customer_id);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/entries/[id]/void error:", err);
    return NextResponse.json(
      { error: "Could not void entry." },
      { status: 500 }
    );
  }
}
