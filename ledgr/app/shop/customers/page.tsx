import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSession, LANG_COOKIE_NAME } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { computeBalanceSummary, type BalanceEntry } from "@/lib/balance";
import { computeAging, type AgingEntry } from "@/lib/aging";
import { derivePromiseState, type StoredPromiseStatus } from "@/lib/promises";
import { isValidUiLanguage, type UiLanguage } from "@/lib/i18n";
import { CustomersClient, type CustomerListItem } from "./CustomersClient";

interface CustomerRow {
  id: string;
  name: string;
  aliases: string[];
  phone: string | null;
  relationship: "new" | "regular" | "family";
  notes: string;
}

type CustomerEntryRow = BalanceEntry & AgingEntry & { customer_id: string };

interface CustomerPromiseRow {
  id: string;
  customer_id: string;
  promised_date: string;
  status: StoredPromiseStatus;
  resolved_at: string | null;
}

export default async function CustomersPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const cookieStore = await cookies();
  const rawLang = cookieStore.get(LANG_COOKIE_NAME)?.value;
  const lang: UiLanguage = isValidUiLanguage(rawLang) ? rawLang : "en";

  const sql = getSql();
  const now = new Date();

  const [rawCustomers, rawEntries, rawPromises] = await Promise.all([
    sql`
      SELECT id, name, aliases, phone, relationship, notes
      FROM customers
      WHERE shop_id = ${session.shopId} AND archived = false
      ORDER BY created_at DESC
    `,
    sql`
      SELECT id, customer_id, type, amount_pkr, occurred_on::text AS occurred_on, status, created_at
      FROM entries
      WHERE shop_id = ${session.shopId}
    `,
    sql`
      SELECT id, customer_id, promised_date::text AS promised_date, status, resolved_at
      FROM promises
      WHERE shop_id = ${session.shopId} AND status != 'void'
    `,
  ]);

  const customers = rawCustomers as CustomerRow[];
  const entries = rawEntries as CustomerEntryRow[];
  const promises = rawPromises as CustomerPromiseRow[];

  const entriesByCustomer = new Map<string, (BalanceEntry & AgingEntry)[]>();
  for (const e of entries) {
    const list = entriesByCustomer.get(e.customer_id) ?? [];
    list.push(e);
    entriesByCustomer.set(e.customer_id, list);
  }

  const promisesByCustomer = new Map<
    string,
    { promised_date: string; status: StoredPromiseStatus; resolved_at: string | null }[]
  >();
  for (const p of promises) {
    const list = promisesByCustomer.get(p.customer_id) ?? [];
    list.push(p);
    promisesByCustomer.set(p.customer_id, list);
  }

  const items: CustomerListItem[] = customers.map((c) => {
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
      oldestUnpaidDays: aging.oldestUnpaidDays,
      brokenPromises,
      openPromises,
    };
  });

  items.sort((a, b) => b.balancePkr - a.balancePkr || a.name.localeCompare(b.name));

  return <CustomersClient initialCustomers={items} lang={lang} />;
}
