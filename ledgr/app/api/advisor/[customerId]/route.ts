import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { uuidSchema } from "@/lib/schemas";
import {
  buildDeterministicAdvisorSentence,
  computeCustomerScore,
  verifySentenceNumbersAgainstFacts,
  type ScoringEntry,
} from "@/lib/scoring";
import type { PromiseRecord } from "@/lib/promises";
import {
  consumeAiDailyQuota,
  RealGeminiClient,
  type GeminiClient,
} from "@/lib/gemini";

export const maxDuration = 30;

const advisorSentenceSchema = z
  .object({
    sentence: z.string().trim().min(5).max(220),
  })
  .strict();

interface RouteContext {
  params: Promise<{ customerId: string }>;
}

export async function handleAdvisorGet(
  request: Request,
  customerId: string,
  deps?: { geminiClient?: GeminiClient; now?: Date }
): Promise<NextResponse> {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!uuidSchema.safeParse(customerId).success) {
    return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const rawAmount = searchParams.get("amount");
  const requestedAmount = rawAmount ? Number.parseInt(rawAmount, 10) : 0;
  if (rawAmount && (Number.isNaN(requestedAmount) || requestedAmount < 0)) {
    return NextResponse.json({ error: "Invalid amount parameter" }, { status: 400 });
  }

  const sql = getSql();
  const now = deps?.now ?? new Date();

  const custRows = (await sql`
    SELECT c.id, c.name, s.default_trial_limit_pkr, s.ui_language
    FROM customers c
    INNER JOIN shops s ON s.id = c.shop_id
    WHERE c.id = ${customerId} AND c.shop_id = ${session.shopId}
    LIMIT 1
  `) as {
    id: string;
    name: string;
    default_trial_limit_pkr: number;
    ui_language: "en" | "ur";
  }[];

  const customer = custRows[0];
  if (!customer) {
    return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  }

  const [rawEntries, rawPromises] = await Promise.all([
    sql`
      SELECT id, type, amount_pkr, occurred_on::text AS occurred_on, status, created_at
      FROM entries
      WHERE shop_id = ${session.shopId} AND customer_id = ${customerId}
    `,
    sql`
      SELECT id, entry_id, promised_date::text AS promised_date, promised_amount_pkr,
             paid_pkr, status, resolved_by_entry_id, resolved_at, created_at
      FROM promises
      WHERE shop_id = ${session.shopId} AND customer_id = ${customerId}
    `,
  ]);

  const scored = computeCustomerScore({
    entries: rawEntries as ScoringEntry[],
    promises: rawPromises as PromiseRecord[],
    defaultTrialLimitPkr: customer.default_trial_limit_pkr,
    requestedAmountPkr: requestedAmount,
    now,
  });

  const deterministicSentence = buildDeterministicAdvisorSentence(
    scored,
    customer.ui_language
  );

  let explanation = deterministicSentence;
  let usedFallback = true;

  // Optional 1-sentence phrasing via Gemini (never changes or adds numbers)
  const skipAi = searchParams.get("fast") === "1";
  if (!skipAi) {
    const quota = await consumeAiDailyQuota(session.shopId, "advisor", { now });
    if (quota.allowed) {
      const gemini = deps?.geminiClient ?? new RealGeminiClient();
      const factsPayload = {
        band: scored.band,
        score: scored.score,
        limit_total: scored.limit_total,
        remaining_credit: scored.remaining_credit,
        balance_pkr: scored.balance_pkr,
        oldest_unpaid_days: scored.oldest_unpaid_days,
        disputes_90d: scored.disputes_90d,
        requested_amount: requestedAmount,
        warn: scored.warn,
      };

      const aiRes = await gemini.generateJson({
        systemInstruction: [
          "Write ONE short, calm sentence advising a kiryana shopkeeper whether to extend udhaar.",
          `Output ONLY JSON: { "sentence": string } in ${customer.ui_language === "ur" ? "Urdu script" : "English"}.`,
          "CRITICAL: Do NOT invent or change ANY number. Every number you write MUST appear verbatim in the provided facts.",
        ].join("\n"),
        text: JSON.stringify(factsPayload),
        schema: advisorSentenceSchema,
      });

      if (aiRes.ok) {
        const allowedNumbers = [
          scored.score,
          scored.limit_total,
          scored.remaining_credit,
          scored.balance_pkr,
          scored.oldest_unpaid_days,
          scored.disputes_90d,
          scored.due_promises_90d,
          scored.kept_on_time_90d,
          requestedAmount,
          0,
        ];
        if (verifySentenceNumbersAgainstFacts(aiRes.data.sentence, allowedNumbers)) {
          explanation = aiRes.data.sentence;
          usedFallback = false;
        }
      }
    }
  }

  return NextResponse.json({
    ...scored,
    explanation,
    usedFallback,
  });
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { customerId } = await context.params;
    return await handleAdvisorGet(request, customerId);
  } catch (err) {
    console.error("GET /api/advisor/[customerId] error:", err);
    return NextResponse.json(
      { error: "Could not compute counter advice." },
      { status: 500 }
    );
  }
}
