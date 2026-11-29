import { NextResponse } from "next/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getSession } from "@/lib/auth";
import { consumeAiDailyQuota, RealGeminiClient } from "@/lib/gemini";
import { runVoiceParsePipeline } from "@/lib/voice/service";
import type { KnownCustomerForVoice } from "@/lib/voice/process";
import { normalizeName } from "@/lib/names";

export const maxDuration = 60;

// Fixed eval date: 2026-11-30 (Monday) in Asia/Karachi
const EVAL_FIXED_NOW = new Date("2026-11-30T07:00:00Z");
const EVAL_CONCURRENCY = 3;
const EVAL_DAILY_CAP = 120; // Allows up to 3 full 40-case runs/day

interface EvalFixture {
  id: string;
  category: string;
  utterance: string;
  expected: {
    intent: string;
    customer_status: "exact" | "ambiguous" | "none" | "missing";
    customer_name: string | null;
    amount_pkr: number | null;
    occurred_on: string;
    promise_date: string | null;
  };
}

const EVAL_CUSTOMERS: KnownCustomerForVoice[] = [
  { id: "c-ali-1", name: "Ali Hassan", aliases: ["Ali", "Aly", "علی"], phone: "923001111111" },
  { id: "c-bilal", name: "Bilal Ahmed", aliases: ["Bilaal", "بلال"], phone: "923002222222" },
  { id: "c-tariq", name: "Tariq Butt", aliases: ["Tariq", "طارق بٹ"], phone: "923003333333" },
  { id: "c-imran", name: "عمران شیخ", aliases: ["Imran Sheikh", "Imran"], phone: "923004444444" },
  { id: "c-nadeem", name: "ندیم قریشی", aliases: ["Nadeem Qureshi", "Nadeem"], phone: "923005555555" },
  { id: "c-rashid", name: "Rashid Mehmood", aliases: ["Rashid", "راشد"], phone: "923006666666" },
  { id: "c-sajid", name: "ساجد علی", aliases: ["Sajid Ali", "Sajid"], phone: "923007777777" },
  { id: "c-kamran", name: "Kamran Malik", aliases: ["Kamran", "کامران"], phone: "923008888888" },
  { id: "c-faisal", name: "Faisal Nawaz", aliases: ["Faisal", "فیصل"], phone: "923009999999" },
  { id: "c-usman", name: "Muhammad Usman", aliases: ["Mohammad Usman", "Usman", "عثمان"], phone: "923001010101" },
];

export async function POST() {
  if (process.env.EVAL_ENABLED !== "true") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const fixturePath = path.resolve(process.cwd(), "tests/fixtures/utterances.json");
  const fixtures = JSON.parse(readFileSync(fixturePath, "utf8")) as EvalFixture[];

  // Reserve eval quota (separate kind='eval_run' cap)
  const quota = await consumeAiDailyQuota(session.shopId, "eval_run", {
    cap: EVAL_DAILY_CAP,
  });
  if (!quota.allowed) {
    return NextResponse.json(
      { error: "Daily eval run cap exceeded." },
      { status: 429 }
    );
  }

  const geminiClient = new RealGeminiClient();
  const rows: {
    id: string;
    category: string;
    ok: boolean;
    intentMatch: boolean;
    customerMatch: boolean;
    amountMatch: boolean;
    dateMatch: boolean;
    errorKind?: string;
  }[] = new Array(fixtures.length);

  let cursor = 0;

  async function worker() {
    while (cursor < fixtures.length) {
      const idx = cursor;
      cursor += 1;
      const fx = fixtures[idx];

      // For the ambiguous-name fixture, include a second "Ali" customer
      const customersForCase =
        fx.expected.customer_status === "ambiguous"
          ? [
              ...EVAL_CUSTOMERS,
              {
                id: "c-ali-2",
                name: "Ali Raza",
                aliases: ["Ali"],
                phone: "923001212121",
              },
            ]
          : EVAL_CUSTOMERS;

      const res = await runVoiceParsePipeline({
        text: fx.utterance,
        knownCustomers: customersForCase,
        geminiClient,
        now: EVAL_FIXED_NOW,
      });

      if (!res.ok) {
        rows[idx] = {
          id: fx.id,
          category: fx.category,
          ok: false,
          intentMatch: false,
          customerMatch: false,
          amountMatch: false,
          dateMatch: false,
          errorKind: res.error.kind,
        };
        continue;
      }

      const p = res.result;
      const intentMatch = p.parse.intent === fx.expected.intent;
      const customerMatch =
        p.customerMatch.status === fx.expected.customer_status &&
        (fx.expected.customer_name === null ||
          normalizeName(p.customerMatch.matchedCustomer?.name ?? p.parse.customer_name ?? "") ===
            normalizeName(fx.expected.customer_name));
      const amountMatch = p.parse.amount_pkr === fx.expected.amount_pkr;
      const dateMatch =
        p.resolvedOccurredOn.iso === fx.expected.occurred_on &&
        (p.resolvedPromiseDate?.iso ?? null) === fx.expected.promise_date;

      rows[idx] = {
        id: fx.id,
        category: fx.category,
        ok: intentMatch && customerMatch && amountMatch && dateMatch,
        intentMatch,
        customerMatch,
        amountMatch,
        dateMatch,
      };
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(EVAL_CONCURRENCY, fixtures.length) }, () =>
      worker()
    )
  );

  const total = rows.length;
  const pct = (count: number) =>
    total === 0 ? 0 : Math.round((count / total) * 1000) / 10;

  const summary = {
    total,
    fixedNow: "2026-11-30 (Asia/Karachi)",
    intentAccuracy: pct(rows.filter((r) => r.intentMatch).length),
    customerAccuracy: pct(rows.filter((r) => r.customerMatch).length),
    amountAccuracy: pct(rows.filter((r) => r.amountMatch).length),
    dateAccuracy: pct(rows.filter((r) => r.dateMatch).length),
    exactMatchAccuracy: pct(rows.filter((r) => r.ok).length),
  };

  const markdown = [
    `| Metric | Accuracy | Count |`,
    `| --- | --- | --- |`,
    `| Intent | ${summary.intentAccuracy}% | ${rows.filter((r) => r.intentMatch).length}/${total} |`,
    `| Customer | ${summary.customerAccuracy}% | ${rows.filter((r) => r.customerMatch).length}/${total} |`,
    `| Amount | ${summary.amountAccuracy}% | ${rows.filter((r) => r.amountMatch).length}/${total} |`,
    `| Resolved Dates | ${summary.dateAccuracy}% | ${rows.filter((r) => r.dateMatch).length}/${total} |`,
    `| Full Exact Match | ${summary.exactMatchAccuracy}% | ${rows.filter((r) => r.ok).length}/${total} |`,
  ].join("\n");

  return NextResponse.json({ summary, markdown, rows });
}
