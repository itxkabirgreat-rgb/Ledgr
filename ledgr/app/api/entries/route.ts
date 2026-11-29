import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSql, syncCustomerPromises } from "@/lib/db";
import { createEntrySchema } from "@/lib/schemas";
import { diffDays, todayKarachi } from "@/lib/dates";
import { computeBalance, type BalanceEntry } from "@/lib/balance";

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

    const {
      customerId,
      type,
      amountPkr,
      note,
      occurredOn,
      promisedDate,
      clientRequestId,
      source,
      items,
      rawTranscript,
      confidence,
    } = parsed.data;

    const now = new Date();
    const today = todayKarachi(now);
    const entryDate = occurredOn ?? today;

    // Server-side date sanity checks (never trust client dates blindly)
    const occurredDelta = diffDays(today, entryDate);
    if (occurredDelta > 0 || occurredDelta < -400) {
      return NextResponse.json(
        { error: "Entry date must be today or within the past 400 days." },
        { status: 400 }
      );
    }

    if (promisedDate) {
      const promiseDelta = diffDays(today, promisedDate);
      if (promiseDelta < 0 || promiseDelta > 180) {
        return NextResponse.json(
          { error: "Promise date must be between today and 180 days ahead." },
          { status: 400 }
        );
      }
    }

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

    // Idempotency check on (shop_id, client_request_id)
    if (clientRequestId) {
      const existingRows = (await sql`
        SELECT id, customer_id, type, amount_pkr, note,
               occurred_on::text AS occurred_on, source, status, created_at
        FROM entries
        WHERE shop_id = ${session.shopId}
          AND client_request_id = ${clientRequestId}::uuid
        LIMIT 1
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

      if (existingRows.length > 0) {
        const balanceRows = (await sql`
          SELECT type, amount_pkr, status
          FROM entries
          WHERE shop_id = ${session.shopId} AND customer_id = ${customerId}
        `) as BalanceEntry[];

        return NextResponse.json(
          {
            entry: existingRows[0],
            idempotent: true,
            balancePkr: computeBalance(balanceRows),
          },
          { status: 200 }
        );
      }
    }

    const itemsJson = JSON.stringify(items ?? []);
    const confidenceJson = confidence ? JSON.stringify(confidence) : null;

    // Insert entry (if concurrent duplicate client_request_id hits unique index, return existing)
    let entry: {
      id: string;
      customer_id: string;
      type: "credit" | "payment";
      amount_pkr: number;
      note: string;
      occurred_on: string;
      source: string;
      status: string;
      created_at: string;
    };

    try {
      const [inserted] = (await sql`
        INSERT INTO entries (
          shop_id, customer_id, type, amount_pkr, items, note,
          occurred_on, source, raw_transcript, confidence, status, client_request_id
        )
        VALUES (
          ${session.shopId}, ${customerId}, ${type}, ${amountPkr}, ${itemsJson}::jsonb, ${note},
          ${entryDate}::date, ${source}, ${rawTranscript ?? null}, ${confidenceJson}::jsonb,
          'recorded', ${clientRequestId ?? null}::uuid
        )
        RETURNING id, customer_id, type, amount_pkr, note, occurred_on::text AS occurred_on, source, status, created_at
      `) as (typeof entry)[];
      entry = inserted;
    } catch (err) {
      const pgCode =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (pgCode === "23505" && clientRequestId) {
        const [existing] = (await sql`
          SELECT id, customer_id, type, amount_pkr, note,
                 occurred_on::text AS occurred_on, source, status, created_at
          FROM entries
          WHERE shop_id = ${session.shopId}
            AND client_request_id = ${clientRequestId}::uuid
          LIMIT 1
        `) as (typeof entry)[];
        if (existing) {
          const balanceRows = (await sql`
            SELECT type, amount_pkr, status
            FROM entries
            WHERE shop_id = ${session.shopId} AND customer_id = ${customerId}
          `) as BalanceEntry[];
          return NextResponse.json(
            {
              entry: existing,
              idempotent: true,
              balancePkr: computeBalance(balanceRows),
            },
            { status: 200 }
          );
        }
      }
      throw err;
    }

    // Recompute customer's balance after this entry
    const balanceRows = (await sql`
      SELECT type, amount_pkr, status
      FROM entries
      WHERE shop_id = ${session.shopId} AND customer_id = ${customerId}
    `) as BalanceEntry[];
    const newBalancePkr = computeBalance(balanceRows);

    // Create promise:
    // - For credit: promise amount is the credit amount
    // - For payment (Item 9): create a promise ONLY for the positive remaining balance after allocation
    if (type === "credit" && promisedDate) {
      await sql`
        INSERT INTO promises (shop_id, customer_id, entry_id, promised_date, promised_amount_pkr, paid_pkr, status)
        VALUES (${session.shopId}, ${customerId}, ${entry.id}, ${promisedDate}::date, ${amountPkr}, 0, 'open')
      `;
    } else if (type === "payment" && promisedDate && newBalancePkr > 0) {
      await sql`
        INSERT INTO promises (shop_id, customer_id, entry_id, promised_date, promised_amount_pkr, paid_pkr, status)
        VALUES (${session.shopId}, ${customerId}, ${entry.id}, ${promisedDate}::date, ${newBalancePkr}, 0, 'open')
      `;
    }

    // Re-run canonical FIFO recompute for this customer
    await syncCustomerPromises(session.shopId, customerId, now);

    return NextResponse.json(
      { entry, balancePkr: newBalancePkr },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/entries error:", err);
    return NextResponse.json(
      { error: "Could not record entry." },
      { status: 500 }
    );
  }
}
