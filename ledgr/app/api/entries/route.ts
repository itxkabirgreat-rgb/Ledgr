import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSql, syncCustomerPromises } from "@/lib/db";
import { createEntrySchema } from "@/lib/schemas";
import { todayKarachi } from "@/lib/dates";

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 25) || 25));

    const sql = getSql();
    const entries = await sql`
      SELECT e.id, e.customer_id, c.name AS customer_name, e.type, e.amount_pkr,
             e.note, e.occurred_on::text AS occurred_on, e.source, e.status, e.created_at
      FROM entries e
      INNER JOIN customers c
        ON c.id = e.customer_id AND c.shop_id = ${session.shopId}
      WHERE e.shop_id = ${session.shopId}
      ORDER BY e.occurred_on DESC, e.created_at DESC
      LIMIT ${limit}
    `;

    return NextResponse.json({ entries });
  } catch (err) {
    console.error("GET /api/entries error:", err);
    return NextResponse.json(
      { error: "Could not load entries." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createEntrySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid entry data" },
        { status: 400 }
      );
    }

    const { customerId, type, amountPkr, note, occurredOn, promisedDate } =
      parsed.data;
    const entryDate = occurredOn ?? todayKarachi();
    const sql = getSql();

    // Verify customer belongs to this shop (IDOR protection)
    const customerCheck = (await sql`
      SELECT id FROM customers
      WHERE id = ${customerId} AND shop_id = ${session.shopId}
      LIMIT 1
    `) as { id: string }[];

    if (customerCheck.length === 0) {
      return NextResponse.json(
        { error: "Customer not found in your shop." },
        { status: 404 }
      );
    }

    const [entry] = (await sql`
      INSERT INTO entries (shop_id, customer_id, type, amount_pkr, items, note, occurred_on, source, status)
      VALUES (${session.shopId}, ${customerId}, ${type}, ${amountPkr}, '[]'::jsonb, ${note}, ${entryDate}::date, 'manual', 'recorded')
      RETURNING id, customer_id, type, amount_pkr, note, occurred_on::text AS occurred_on, source, status, created_at
    `) as {
      id: string;
      customer_id: string;
      type: "credit" | "payment";
      amount_pkr: number;
      note: string;
      occurred_on: string;
      source: string;
      status: string;
      created_at: string;
    }[];

    if (type === "credit" && promisedDate) {
      await sql`
        INSERT INTO promises (shop_id, customer_id, entry_id, promised_date, promised_amount_pkr, status)
        VALUES (${session.shopId}, ${customerId}, ${entry.id}, ${promisedDate}::date, ${amountPkr}, 'open')
      `;
    }

    // Always re-run FIFO allocation so payments cascade cleanly across open/partial promises
    await syncCustomerPromises(session.shopId, customerId);

    return NextResponse.json({ entry }, { status: 201 });
  } catch (err) {
    console.error("POST /api/entries error:", err);
    return NextResponse.json(
      { error: "Could not record entry." },
      { status: 500 }
    );
  }
}
