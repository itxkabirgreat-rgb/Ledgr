import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { createCustomerSchema } from "@/lib/schemas";
import { computeBalanceSummary, type BalanceEntry } from "@/lib/balance";
import { computeAging, type AgingEntry } from "@/lib/aging";
import { derivePromiseState, type StoredPromiseStatus } from "@/lib/promises";
import { matchCustomers } from "@/lib/names";

interface CustomerRow {
  id: string;
  name: string;
  aliases: string[];
  phone: string | null;
  relationship: "new" | "regular" | "family";
  notes: string;
  archived: boolean;
  created_at: string;
}

interface EntryRow extends BalanceEntry, AgingEntry {
  customer_id: string;
}

interface PromiseRow {
  id: string;
  customer_id: string;
  promised_date: string;
  promised_amount_pkr: number;
  status: StoredPromiseStatus;
  resolved_at: string | null;
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q")?.trim() ?? "";
    const includeArchived = searchParams.get("archived") === "true";

    const sql = getSql();
    const now = new Date();

    const customers = (await sql`
      SELECT id, name, aliases, phone, relationship, notes, archived, created_at
      FROM customers
      WHERE shop_id = ${session.shopId}
        AND (${includeArchived} OR archived = false)
      ORDER BY created_at DESC
    `) as CustomerRow[];

    const entries = (await sql`
      SELECT id, customer_id, type, amount_pkr, occurred_on::text AS occurred_on, status, created_at
      FROM entries
      WHERE shop_id = ${session.shopId}
    `) as EntryRow[];

    const promises = (await sql`
      SELECT id, customer_id, promised_date::text AS promised_date, promised_amount_pkr, status, resolved_at
      FROM promises
      WHERE shop_id = ${session.shopId}
        AND status != 'void'
    `) as PromiseRow[];

    const entriesByCustomer = new Map<string, EntryRow[]>();
    for (const e of entries) {
      const list = entriesByCustomer.get(e.customer_id) ?? [];
      list.push(e);
      entriesByCustomer.set(e.customer_id, list);
    }

    const promisesByCustomer = new Map<string, PromiseRow[]>();
    for (const p of promises) {
      const list = promisesByCustomer.get(p.customer_id) ?? [];
      list.push(p);
      promisesByCustomer.set(p.customer_id, list);
    }

    const enriched = customers.map((c) => {
      const custEntries = entriesByCustomer.get(c.id) ?? [];
      const custPromises = promisesByCustomer.get(c.id) ?? [];
      const balance = computeBalanceSummary(custEntries);
      const aging = computeAging(custEntries, now);

      let brokenPromises = 0;
      let openPromises = 0;
      for (const p of custPromises) {
        const state = derivePromiseState(p, now);
        if (state === "broken") brokenPromises += 1;
        else if (state === "open" || state === "partial") openPromises += 1;
      }

      return {
        ...c,
        balancePkr: balance.balancePkr,
        hasDisputed: balance.hasDisputed,
        disputedCount: balance.disputedCount,
        oldestUnpaidDays: aging.oldestUnpaidDays,
        agingBucket: aging.bucket,
        brokenPromises,
        openPromises,
      };
    });

    if (query) {
      const matched = matchCustomers(query, enriched).map((m) => m.customer);
      return NextResponse.json({ customers: matched });
    }

    // Default sort: highest balance owed first, then name
    enriched.sort((a, b) => b.balancePkr - a.balancePkr || a.name.localeCompare(b.name));
    return NextResponse.json({ customers: enriched });
  } catch (err) {
    console.error("GET /api/customers error:", err);
    return NextResponse.json(
      { error: "Could not load customers." },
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
    const parsed = createCustomerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid customer data" },
        { status: 400 }
      );
    }

    const { name, aliases, phone, relationship, notes } = parsed.data;
    const sql = getSql();

    const [created] = (await sql`
      INSERT INTO customers (shop_id, name, aliases, phone, relationship, notes)
      VALUES (${session.shopId}, ${name}, ${aliases}, ${phone}, ${relationship}, ${notes})
      RETURNING id, name, aliases, phone, relationship, notes, archived, created_at
    `) as CustomerRow[];

    return NextResponse.json({ customer: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/customers error:", err);
    return NextResponse.json(
      { error: "Could not create customer." },
      { status: 500 }
    );
  }
}
