import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { todayKarachi } from "@/lib/dates";
import { derivePromiseState, type StoredPromiseStatus } from "@/lib/promises";
import { consumeAiDailyQuota, RealGeminiClient } from "@/lib/gemini";
import {
  buildDeterministicBriefing,
  verifyBriefingNumbers,
  type BriefingFacts,
} from "@/lib/briefing";

export const maxDuration = 30;

const briefingTextSchema = z
  .object({
    briefing: z.string().trim().min(10).max(450),
  })
  .strict();

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const lang: "en" | "ur" = searchParams.get("lang") === "ur" ? "ur" : "en";
    const now = new Date();
    const today = todayKarachi(now);
    const sql = getSql();

    // Check daily cache first (one per shop/day/lang)
    const cached = (await sql`
      SELECT text, facts, created_at
      FROM briefings
      WHERE shop_id = ${session.shopId}
        AND day = ${today}::date
        AND lang = ${lang}
      LIMIT 1
    `) as { text: string; facts: BriefingFacts; created_at: string }[];

    if (cached.length > 0) {
      return NextResponse.json({
        day: today,
        lang,
        text: cached[0].text,
        facts: cached[0].facts,
        cached: true,
      });
    }

    // Compute verified facts strictly from SQL scoped by session.shopId
    const [rawTodayEntries, rawPromises, rawPendingConf, rawDisputes] =
      await Promise.all([
        sql`
          SELECT type, amount_pkr
          FROM entries
          WHERE shop_id = ${session.shopId}
            AND status != 'void'
            AND occurred_on = ${today}::date
        `,
        sql`
          SELECT p.id, p.customer_id, c.name AS customer_name,
                 p.promised_date::text AS promised_date, p.promised_amount_pkr,
                 p.paid_pkr, p.status, p.resolved_at
          FROM promises p
          INNER JOIN customers c ON c.id = p.customer_id AND c.shop_id = ${session.shopId}
          WHERE p.shop_id = ${session.shopId}
            AND p.status != 'void'
        `,
        sql`
          SELECT count(*)::int AS count
          FROM confirmations cf
          INNER JOIN entries e ON e.id = cf.entry_id AND e.shop_id = ${session.shopId}
          WHERE cf.shop_id = ${session.shopId}
            AND cf.status = 'pending'
            AND e.status != 'void'
        `,
        sql`
          SELECT count(*)::int AS count
          FROM entries
          WHERE shop_id = ${session.shopId}
            AND status = 'disputed'
        `,
      ]);

    let todayCreditPkr = 0;
    let todayPaymentPkr = 0;
    for (const e of rawTodayEntries as { type: "credit" | "payment"; amount_pkr: number }[]) {
      if (e.type === "credit") todayCreditPkr += e.amount_pkr;
      else todayPaymentPkr += e.amount_pkr;
    }

    const overdueByCustomer = new Map<string, { name: string; overduePkr: number }>();
    let overduePromiseCount = 0;
    let overduePromiseAmountPkr = 0;

    for (const p of rawPromises as {
      customer_id: string;
      customer_name: string;
      promised_date: string;
      promised_amount_pkr: number;
      paid_pkr: number;
      status: StoredPromiseStatus;
      resolved_at: string | null;
    }[]) {
      if (derivePromiseState(p, now) === "broken") {
        const rem = Math.max(0, p.promised_amount_pkr - (p.paid_pkr ?? 0));
        overduePromiseCount += 1;
        overduePromiseAmountPkr += rem;
        const prev = overdueByCustomer.get(p.customer_id);
        overdueByCustomer.set(p.customer_id, {
          name: p.customer_name,
          overduePkr: (prev?.overduePkr ?? 0) + rem,
        });
      }
    }

    const topFollowUps = Array.from(overdueByCustomer.values())
      .sort((a, b) => b.overduePkr - a.overduePkr)
      .slice(0, 3);

    const facts: BriefingFacts = {
      day: today,
      todayCreditPkr,
      todayPaymentPkr,
      overduePromiseCount,
      overduePromiseAmountPkr,
      pendingConfirmationsCount: Number(
        (rawPendingConf as { count: number }[])[0]?.count ?? 0
      ),
      disputedEntriesCount: Number(
        (rawDisputes as { count: number }[])[0]?.count ?? 0
      ),
      topFollowUps,
    };

    let briefingText = buildDeterministicBriefing(facts, lang);
    let usedFallback = true;

    const quota = await consumeAiDailyQuota(session.shopId, "briefing", { now });
    if (quota.allowed) {
      const gemini = new RealGeminiClient();
      const aiRes = await gemini.generateJson({
        systemInstruction: [
          "Write a calm 30-second daily shop briefing (maximum 60 words).",
          `Output ONLY JSON: { "briefing": string } in ${lang === "ur" ? "Urdu script" : "English"}.`,
          "CRITICAL: Use ONLY the exact numbers provided in the facts. Never invent or change any number.",
        ].join("\n"),
        text: JSON.stringify(facts),
        schema: briefingTextSchema,
      });

      if (aiRes.ok && verifyBriefingNumbers(aiRes.data.briefing, facts)) {
        const wordCount = aiRes.data.briefing.split(/\s+/).filter(Boolean).length;
        if (wordCount <= 65) {
          briefingText = aiRes.data.briefing;
          usedFallback = false;
        }
      }
    }

    // Cache one per (shop_id, day, lang)
    await sql`
      INSERT INTO briefings (shop_id, day, lang, text, facts)
      VALUES (${session.shopId}, ${today}::date, ${lang}, ${briefingText}, ${JSON.stringify(facts)}::jsonb)
      ON CONFLICT (shop_id, day, lang) DO NOTHING
    `;

    return NextResponse.json({
      day: today,
      lang,
      text: briefingText,
      facts,
      cached: false,
      usedFallback,
    });
  } catch (err) {
    console.error("GET /api/briefing error:", err instanceof Error ? err.name : "Error");
    return NextResponse.json(
      { error: "Could not load daily briefing." },
      { status: 500 }
    );
  }
}
