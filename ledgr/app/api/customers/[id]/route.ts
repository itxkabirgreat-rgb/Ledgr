import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { updateCustomerSchema, uuidSchema } from "@/lib/schemas";
import { computeBalanceSummary, type BalanceEntry } from "@/lib/balance";
import { computeAging, type AgingEntry } from "@/lib/aging";
import {
  allocatePaymentsFIFO,
  type PaymentForAllocation,
  type PromiseRecord,
} from "@/lib/promises";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const sql = getSql();
    const now = new Date();

    const customerRows = (await sql`
      SELECT id, name, aliases, phone, relationship, notes, archived, created_at
      FROM customers
      WHERE id = ${id} AND shop_id = ${session.shopId}
      LIMIT 1
    `) as {
      id: string;
      name: string;
      aliases: string[];
      phone: string | null;
      relationship: "new" | "regular" | "family";
      notes: string;
      archived: boolean;
      created_at: string;
    }[];

    const customer = customerRows[0];
    if (!customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const entries = (await sql`
      SELECT e.id, e.type, e.amount_pkr, e.items, e.note,
             e.occurred_on::text AS occurred_on, e.source, e.status,
             e.created_at, e.voided_at,
             c.status AS confirmation_status
      FROM entries e
      LEFT JOIN confirmations c
        ON c.entry_id = e.id AND c.shop_id = ${session.shopId}
      WHERE e.shop_id = ${session.shopId}
        AND e.customer_id = ${id}
      ORDER BY e.occurred_on DESC, e.created_at DESC
    `) as (BalanceEntry &
      AgingEntry & {
        items: unknown;
        note: string;
        source: string;
        voided_at: string | null;
        confirmation_status: string | null;
      })[];

    const promiseRows = (await sql`
      SELECT id, entry_id, promised_date::text AS promised_date, promised_amount_pkr,
             status, resolved_by_entry_id, resolved_at, created_at
      FROM promises
      WHERE shop_id = ${session.shopId}
        AND customer_id = ${id}
      ORDER BY promised_date ASC, created_at ASC
    `) as PromiseRecord[];

    const paymentEntries: PaymentForAllocation[] = entries
      .filter((e) => e.type === "payment")
      .map((e) => ({
        id: e.id,
        amount_pkr: e.amount_pkr,
        occurred_on: e.occurred_on,
        status: e.status,
        created_at: e.created_at,
      }));

    const allocatedPromises = allocatePaymentsFIFO(promiseRows, paymentEntries, now);
    const allocatedById = new Map(allocatedPromises.map((p) => [p.id, p]));

    const promises = promiseRows.map((p) => {
      const alloc = allocatedById.get(p.id);
      return {
        ...p,
        allocated_pkr: alloc?.allocated_pkr ?? 0,
        remaining_pkr: alloc?.remaining_pkr ?? p.promised_amount_pkr,
        display_state: alloc?.display_state ?? "open",
      };
    });

    const balance = computeBalanceSummary(entries);
    const aging = computeAging(entries, now);

    return NextResponse.json({
      customer,
      balance,
      aging,
      entries,
      promises,
    });
  } catch (err) {
    console.error("GET /api/customers/[id] error:", err);
    return NextResponse.json(
      { error: "Could not load customer details." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const parsed = updateCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid customer update" },
        { status: 400 }
      );
    }

    const sql = getSql();
    const existing = (await sql`
      SELECT id, name, aliases, phone, relationship, notes, archived
      FROM customers
      WHERE id = ${id} AND shop_id = ${session.shopId}
      LIMIT 1
    `) as {
      id: string;
      name: string;
      aliases: string[];
      phone: string | null;
      relationship: "new" | "regular" | "family";
      notes: string;
      archived: boolean;
    }[];

    if (existing.length === 0) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const current = existing[0];
    const nextName = parsed.data.name ?? current.name;
    const nextAliases = parsed.data.aliases ?? current.aliases;
    const nextPhone =
      parsed.data.phone !== undefined ? parsed.data.phone : current.phone;
    const nextRelationship = parsed.data.relationship ?? current.relationship;
    const nextNotes = parsed.data.notes ?? current.notes;
    const nextArchived = parsed.data.archived ?? current.archived;

    const [updated] = await sql`
      UPDATE customers
      SET name = ${nextName},
          aliases = ${nextAliases},
          phone = ${nextPhone},
          relationship = ${nextRelationship},
          notes = ${nextNotes},
          archived = ${nextArchived}
      WHERE id = ${id} AND shop_id = ${session.shopId}
      RETURNING id, name, aliases, phone, relationship, notes, archived, created_at
    `;

    return NextResponse.json({ customer: updated });
  } catch (err) {
    console.error("PATCH /api/customers/[id] error:", err);
    return NextResponse.json(
      { error: "Could not update customer." },
      { status: 500 }
    );
  }
}
