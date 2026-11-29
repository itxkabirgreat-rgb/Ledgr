import { getSql } from "./db";
import { computeBalance, formatPKR, type BalanceEntry } from "./balance";
import { derivePromiseState, type StoredPromiseStatus } from "./promises";
import { addDays, todayKarachi, weekdayIsoKarachi } from "./dates";
import { matchCustomers, type MatchableCustomer } from "./names";

/**
 * F7 Ask Ledgr read-only tools.
 * CRITICAL SECURITY RULE: Every tool takes `shopId` ONLY from the verified session.
 * Any `shop_id` or `shopId` inside model-supplied arguments is completely ignored.
 */

export const ASK_FUNCTION_DECLARATIONS = [
  {
    name: "get_customer_balance",
    description: "Get the current PKR balance and disputed status for a customer by name.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Customer name or alias" },
      },
      required: ["name"],
    },
  },
  {
    name: "list_top_debtors",
    description: "List customers who owe the shop the highest balances.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "Max customers to return (1..20)" },
      },
    },
  },
  {
    name: "list_overdue_promises",
    description: "List currently broken/overdue customer payment promises.",
    parametersJsonSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "get_today_summary",
    description: "Get today's total credit extended, payments collected, and entry count.",
    parametersJsonSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "get_customer_history",
    description: "Get recent ledger entries for a specific customer by name.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Customer name or alias" },
        limit: { type: "integer", description: "Number of recent entries (1..20)" },
      },
      required: ["name"],
    },
  },
  {
    name: "compare_weeks",
    description: "Compare this week vs last week (Monday-Sunday Asia/Karachi) credits and payments.",
    parametersJsonSchema: {
      type: "object",
      properties: {},
    },
  },
];

async function resolveShopCustomerByName(
  shopId: string,
  queryName: string
): Promise<
  | { status: "exact"; customer: MatchableCustomer }
  | { status: "ambiguous"; candidates: string[] }
  | { status: "none" }
> {
  const sql = getSql();
  const rows = (await sql`
    SELECT id, name, aliases, phone
    FROM customers
    WHERE shop_id = ${shopId} AND archived = false
  `) as MatchableCustomer[];

  const matched = matchCustomers(queryName, rows, 0.72);
  if (matched.length === 0) return { status: "none" };
  if (matched.length >= 2 && matched[0].score - matched[1].score < 0.08) {
    return {
      status: "ambiguous",
      candidates: matched.slice(0, 5).map((m) => m.customer.name),
    };
  }
  return { status: "exact", customer: matched[0].customer };
}

/**
 * Executes a single read-only Ask tool strictly scoped to `sessionShopId`.
 */
export async function executeAskTool(
  sessionShopId: string,
  toolName: string,
  rawArgs: Record<string, unknown>,
  now: Date = new Date()
): Promise<Record<string, unknown>> {
  const sql = getSql();
  const today = todayKarachi(now);

  switch (toolName) {
    case "get_customer_balance": {
      const name = String(rawArgs.name ?? "").trim();
      if (!name) return { status: "error", message: "Customer name is required." };
      const lookup = await resolveShopCustomerByName(sessionShopId, name);
      if (lookup.status !== "exact") return lookup;

      const entries = (await sql`
        SELECT type, amount_pkr, status
        FROM entries
        WHERE shop_id = ${sessionShopId} AND customer_id = ${lookup.customer.id}
      `) as BalanceEntry[];

      const balancePkr = computeBalance(entries);
      const disputedCount = entries.filter((e) => e.status === "disputed").length;
      return {
        status: "ok",
        customer: lookup.customer.name,
        balance_pkr: balancePkr,
        disputed_count: disputedCount,
      };
    }

    case "list_top_debtors": {
      const limit = Math.min(20, Math.max(1, Number(rawArgs.limit ?? 5) || 5));
      const rows = (await sql`
        SELECT c.name,
               COALESCE(SUM(CASE
                 WHEN e.status != 'void' AND e.type = 'credit' THEN e.amount_pkr
                 WHEN e.status != 'void' AND e.type = 'payment' THEN -e.amount_pkr
                 ELSE 0 END), 0)::int AS balance_pkr
        FROM customers c
        LEFT JOIN entries e ON e.customer_id = c.id AND e.shop_id = ${sessionShopId}
        WHERE c.shop_id = ${sessionShopId} AND c.archived = false
        GROUP BY c.id, c.name
        HAVING COALESCE(SUM(CASE
                 WHEN e.status != 'void' AND e.type = 'credit' THEN e.amount_pkr
                 WHEN e.status != 'void' AND e.type = 'payment' THEN -e.amount_pkr
                 ELSE 0 END), 0) > 0
        ORDER BY balance_pkr DESC
        LIMIT ${limit}
      `) as { name: string; balance_pkr: number }[];

      return { status: "ok", debtors: rows };
    }

    case "list_overdue_promises": {
      const rows = (await sql`
        SELECT c.name AS customer, p.promised_date::text AS promised_date,
               p.promised_amount_pkr, p.paid_pkr, p.status, p.resolved_at
        FROM promises p
        INNER JOIN customers c ON c.id = p.customer_id AND c.shop_id = ${sessionShopId}
        WHERE p.shop_id = ${sessionShopId} AND p.status != 'void'
        ORDER BY p.promised_date ASC
      `) as {
        customer: string;
        promised_date: string;
        promised_amount_pkr: number;
        paid_pkr: number;
        status: StoredPromiseStatus;
        resolved_at: string | null;
      }[];

      const overdue = rows
        .filter((r) => derivePromiseState(r, now) === "broken")
        .map((r) => ({
          customer: r.customer,
          promised_date: r.promised_date,
          remaining_pkr: Math.max(0, r.promised_amount_pkr - (r.paid_pkr ?? 0)),
        }));

      return { status: "ok", count: overdue.length, overdue_promises: overdue };
    }

    case "get_today_summary": {
      const rows = (await sql`
        SELECT type, amount_pkr
        FROM entries
        WHERE shop_id = ${sessionShopId}
          AND status != 'void'
          AND occurred_on = ${today}::date
      `) as { type: "credit" | "payment"; amount_pkr: number }[];

      let creditPkr = 0;
      let paymentPkr = 0;
      for (const r of rows) {
        if (r.type === "credit") creditPkr += r.amount_pkr;
        else paymentPkr += r.amount_pkr;
      }

      return {
        status: "ok",
        date: today,
        entry_count: rows.length,
        credit_pkr: creditPkr,
        payment_pkr: paymentPkr,
      };
    }

    case "get_customer_history": {
      const name = String(rawArgs.name ?? "").trim();
      if (!name) return { status: "error", message: "Customer name is required." };
      const limit = Math.min(20, Math.max(1, Number(rawArgs.limit ?? 8) || 8));
      const lookup = await resolveShopCustomerByName(sessionShopId, name);
      if (lookup.status !== "exact") return lookup;

      const entries = (await sql`
        SELECT type, amount_pkr, note, occurred_on::text AS occurred_on, status
        FROM entries
        WHERE shop_id = ${sessionShopId}
          AND customer_id = ${lookup.customer.id}
          AND status != 'void'
        ORDER BY occurred_on DESC, created_at DESC
        LIMIT ${limit}
      `) as {
        type: string;
        amount_pkr: number;
        note: string;
        occurred_on: string;
        status: string;
      }[];

      return { status: "ok", customer: lookup.customer.name, entries };
    }

    case "compare_weeks": {
      // Monday-Sunday in Asia/Karachi
      const isoDay = weekdayIsoKarachi(now); // 1=Mon..7=Sun
      const thisWeekStart = addDays(today, -(isoDay - 1));
      const lastWeekStart = addDays(thisWeekStart, -7);
      const lastWeekEnd = addDays(thisWeekStart, -1);

      const rows = (await sql`
        SELECT type, amount_pkr, occurred_on::text AS occurred_on
        FROM entries
        WHERE shop_id = ${sessionShopId}
          AND status != 'void'
          AND occurred_on >= ${lastWeekStart}::date
          AND occurred_on <= ${today}::date
      `) as { type: "credit" | "payment"; amount_pkr: number; occurred_on: string }[];

      let thisCredit = 0;
      let thisPayment = 0;
      let lastCredit = 0;
      let lastPayment = 0;

      for (const r of rows) {
        if (r.occurred_on >= thisWeekStart) {
          if (r.type === "credit") thisCredit += r.amount_pkr;
          else thisPayment += r.amount_pkr;
        } else if (r.occurred_on <= lastWeekEnd) {
          if (r.type === "credit") lastCredit += r.amount_pkr;
          else lastPayment += r.amount_pkr;
        }
      }

      return {
        status: "ok",
        this_week: { start: thisWeekStart, end: today, credit_pkr: thisCredit, payment_pkr: thisPayment },
        last_week: { start: lastWeekStart, end: lastWeekEnd, credit_pkr: lastCredit, payment_pkr: lastPayment },
      };
    }

    default:
      return { status: "error", message: `Unknown tool: ${toolName}` };
  }
}

/**
 * Extracts all numeric tokens from an object tree (recursively) for answer verification.
 */
function collectNumbers(value: unknown, out: Set<number>): void {
  if (typeof value === "number" && Number.isFinite(value)) {
    out.add(Math.round(value));
    out.add(Math.abs(Math.round(value)));
    return;
  }
  if (typeof value === "string") {
    const matches = value.match(/\d+/g) ?? [];
    for (const m of matches) out.add(Number.parseInt(m, 10));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, out);
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const v of Object.values(value)) collectNumbers(v, out);
  }
}

/**
 * Verifies that every number appearing in the model's answer exists in the tool results.
 * If the model invented ANY number, returns false so caller falls back to deterministic summary.
 */
export function verifyAskAnswerNumbers(
  answerText: string,
  toolResults: readonly Record<string, unknown>[]
): boolean {
  const allowed = new Set<number>([0]);
  for (const res of toolResults) {
    collectNumbers(res, allowed);
  }

  const ascii = answerText
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
  const found = ascii.match(/\d[\d,]*/g) ?? [];

  for (const raw of found) {
    const num = Number.parseInt(raw.replace(/,/g, ""), 10);
    if (!allowed.has(num)) {
      return false;
    }
  }
  return true;
}

/**
 * Deterministic fallback renderer from raw tool results (zero hallucination possible).
 */
export function buildDeterministicAskFallback(
  toolResults: readonly { name: string; result: Record<string, unknown> }[],
  lang: "en" | "ur"
): string {
  if (toolResults.length === 0) {
    return lang === "ur"
      ? "اس سوال کے لیے کھاتے میں کوئی ریکارڈ نہیں ملا۔"
      : "No matching records were found in your shop ledger.";
  }

  const lines: string[] = [];
  for (const { name, result } of toolResults) {
    if (result.status === "ambiguous" && Array.isArray(result.candidates)) {
      lines.push(
        lang === "ur"
          ? `ایک سے زیادہ گاہک ملے: ${result.candidates.join("، ")}۔ براہ کرم نام واضح کریں۔`
          : `Multiple customers matched: ${result.candidates.join(", ")}. Which one do you mean?`
      );
      continue;
    }
    if (result.status === "none") {
      lines.push(
        lang === "ur"
          ? "اس نام کا کوئی گاہک آپ کی دکان میں نہیں ملا۔"
          : "No customer with that name was found in your shop."
      );
      continue;
    }

    if (name === "get_customer_balance" && result.status === "ok") {
      lines.push(
        `${String(result.customer)}: ${formatPKR(Number(result.balance_pkr ?? 0), { lang })}`
      );
    } else if (name === "list_top_debtors" && Array.isArray(result.debtors)) {
      const list = result.debtors as { name: string; balance_pkr: number }[];
      if (list.length === 0) {
        lines.push(lang === "ur" ? "کسی گاہک کا ادھار باقی نہیں۔" : "No customers currently owe a balance.");
      } else {
        lines.push(
          list
            .map((d) => `${d.name}: ${formatPKR(d.balance_pkr, { lang })}`)
            .join(" · ")
        );
      }
    } else if (name === "list_overdue_promises") {
      const list = (result.overdue_promises ?? []) as {
        customer: string;
        remaining_pkr: number;
      }[];
      if (list.length === 0) {
        lines.push(lang === "ur" ? "کوئی وعدہ اوورڈیو نہیں۔" : "No overdue promises right now.");
      } else {
        lines.push(
          `${list.length} overdue: ` +
            list
              .slice(0, 5)
              .map((p) => `${p.customer} (${formatPKR(p.remaining_pkr, { lang })})`)
              .join(", ")
        );
      }
    } else if (name === "get_today_summary") {
      lines.push(
        `Today (${String(result.date)}): Credit ${formatPKR(Number(result.credit_pkr ?? 0), { lang })}, Payments ${formatPKR(Number(result.payment_pkr ?? 0), { lang })} (${Number(result.entry_count ?? 0)} entries).`
      );
    } else if (name === "compare_weeks") {
      const tw = result.this_week as { credit_pkr: number; payment_pkr: number };
      const lw = result.last_week as { credit_pkr: number; payment_pkr: number };
      lines.push(
        `This week: Credit ${formatPKR(tw.credit_pkr, { lang })}, Payments ${formatPKR(tw.payment_pkr, { lang })}. Last week: Credit ${formatPKR(lw.credit_pkr, { lang })}, Payments ${formatPKR(lw.payment_pkr, { lang })}.`
      );
    } else if (name === "get_customer_history") {
      const entries = (result.entries ?? []) as {
        occurred_on: string;
        type: string;
        amount_pkr: number;
      }[];
      lines.push(
        `${String(result.customer)} (${entries.length} entries): ` +
          entries
            .slice(0, 5)
            .map((e) => `${e.occurred_on} ${e.type} ${formatPKR(e.amount_pkr, { lang })}`)
            .join("; ")
      );
    }
  }

  return lines.join("\n") || "No matching records found.";
}
