import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSession, LANG_COOKIE_NAME } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { uuidSchema } from "@/lib/schemas";
import { computeBalanceSummary, type BalanceEntry } from "@/lib/balance";
import { computeAging, type AgingEntry } from "@/lib/aging";
import {
  allocatePaymentsFIFO,
  type PaymentForAllocation,
  type PromiseRecord,
} from "@/lib/promises";
import { todayKarachi } from "@/lib/dates";
import { isValidUiLanguage, type UiLanguage } from "@/lib/i18n";
import { CustomerDetailClient } from "./CustomerDetailClient";

interface PageProps {
  params: Promise<{ id: string }>;
}

type DetailEntryRow = BalanceEntry &
  AgingEntry & {
    note: string;
    source: string;
    voided_at: string | null;
    confirmation_status: string | null;
  };

export default async function CustomerDetailPage({ params }: PageProps) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const cookieStore = await cookies();
  const rawLang = cookieStore.get(LANG_COOKIE_NAME)?.value;
  const lang: UiLanguage = isValidUiLanguage(rawLang) ? rawLang : "en";

  const sql = getSql();
  const now = new Date();
  const today = todayKarachi(now);

  // Strict IDOR protection: always filter by session.shopId
  const customerRows = (await sql`
    SELECT id, name, aliases, phone, relationship, notes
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
  }[];

  const customer = customerRows[0];
  if (!customer) {
    notFound();
  }

  const [rawEntries, rawPromiseRows] = await Promise.all([
    sql`
      SELECT e.id, e.type, e.amount_pkr, e.note,
             e.occurred_on::text AS occurred_on, e.source, e.status,
             e.created_at, e.voided_at,
             c.status AS confirmation_status
      FROM entries e
      LEFT JOIN confirmations c
        ON c.entry_id = e.id AND c.shop_id = ${session.shopId}
      WHERE e.shop_id = ${session.shopId} AND e.customer_id = ${id}
      ORDER BY e.occurred_on DESC, e.created_at DESC
    `,
    sql`
      SELECT id, entry_id, promised_date::text AS promised_date, promised_amount_pkr,
             status, resolved_by_entry_id, resolved_at, created_at
      FROM promises
      WHERE shop_id = ${session.shopId} AND customer_id = ${id}
      ORDER BY promised_date DESC, created_at DESC
    `,
  ]);

  const entries = rawEntries as DetailEntryRow[];
  const promiseRows = rawPromiseRows as PromiseRecord[];

  const paymentEntries: PaymentForAllocation[] = entries
    .filter((e) => e.type === "payment")
    .map((e) => ({
      id: e.id,
      amount_pkr: e.amount_pkr,
      occurred_on: e.occurred_on,
      status: e.status,
      created_at: e.created_at,
    }));

  const allocated = allocatePaymentsFIFO(promiseRows, paymentEntries, now);
  const allocMap = new Map(allocated.map((a) => [a.id, a]));

  const promises = promiseRows.map((p) => {
    const alloc = allocMap.get(p.id);
    return {
      id: p.id,
      promised_date: p.promised_date,
      promised_amount_pkr: p.promised_amount_pkr,
      allocated_pkr: alloc?.allocated_pkr ?? 0,
      remaining_pkr: alloc?.remaining_pkr ?? p.promised_amount_pkr,
      display_state: alloc?.display_state ?? "open",
    };
  });

  const balance = computeBalanceSummary(entries);
  const aging = computeAging(entries, now);

  return (
    <CustomerDetailClient
      customer={customer}
      balance={balance}
      aging={aging}
      entries={entries}
      promises={promises}
      today={today}
      lang={lang}
    />
  );
}
