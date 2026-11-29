import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { computeBalance, type BalanceEntry } from "@/lib/balance";
import { computeAging, type AgingEntry } from "@/lib/aging";
import { derivePromiseState, type StoredPromiseStatus } from "@/lib/promises";
import { diffDays, todayKarachi, toIsoDateKarachi } from "@/lib/dates";
import {
  consumeAiDailyQuota,
  RealGeminiClient,
  type GeminiClient,
} from "@/lib/gemini";
import {
  buildDeterministicReminderTemplate,
  draftReminder,
  type CustomerRelationship,
  type ReminderFacts,
} from "@/lib/reminders";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

export const maxDuration = 30;

const draftReminderRequestSchema = z
  .object({
    customerId: z.string().uuid("Invalid customer ID"),
    tone: z.enum(["soft", "neutral", "firm"]),
    language: z.enum(["roman-ur", "ur", "en"]),
  })
  .strict();

export async function handleReminderDraft(
  request: Request,
  deps?: { geminiClient?: GeminiClient; now?: Date }
): Promise<NextResponse> {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = draftReminderRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid reminder request" },
      { status: 400 }
    );
  }

  const { customerId, tone, language } = parsed.data;
  const sql = getSql();
  const now = deps?.now ?? new Date();
  const today = todayKarachi(now);

  const custRows = (await sql`
    SELECT c.id, c.name, c.phone, c.relationship, s.name AS shop_name
    FROM customers c
    INNER JOIN shops s ON s.id = c.shop_id
    WHERE c.id = ${customerId} AND c.shop_id = ${session.shopId}
    LIMIT 1
  `) as {
    id: string;
    name: string;
    phone: string | null;
    relationship: CustomerRelationship;
    shop_name: string;
  }[];

  const customer = custRows[0];
  if (!customer) {
    return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  }

  const [rawEntries, rawPromises, rawLastReminder] = await Promise.all([
    sql`
      SELECT id, type, amount_pkr, occurred_on::text AS occurred_on, status, created_at
      FROM entries
      WHERE shop_id = ${session.shopId} AND customer_id = ${customerId}
    `,
    sql`
      SELECT id, promised_date::text AS promised_date, status, resolved_at
      FROM promises
      WHERE shop_id = ${session.shopId} AND customer_id = ${customerId} AND status != 'void'
    `,
    sql`
      SELECT created_at
      FROM reminders
      WHERE shop_id = ${session.shopId} AND customer_id = ${customerId}
      ORDER BY created_at DESC
      LIMIT 1
    `,
  ]);

  const entries = rawEntries as (BalanceEntry & AgingEntry)[];
  const promises = rawPromises as {
    id: string;
    promised_date: string;
    status: StoredPromiseStatus;
    resolved_at: string | null;
  }[];
  const lastReminder = (rawLastReminder as { created_at: string }[])[0] ?? null;

  const balancePkr = computeBalance(entries);
  if (balancePkr <= 0) {
    return NextResponse.json(
      { error: "This customer has no outstanding balance to remind about." },
      { status: 400 }
    );
  }

  const aging = computeAging(entries, now);
  let hasBrokenPromise = false;
  let paidOnTimeBefore = false;
  for (const p of promises) {
    const state = derivePromiseState(p, now);
    if (state === "broken") hasBrokenPromise = true;
    if (state === "kept_on_time") paidOnTimeBefore = true;
  }

  const lastReminderDate = lastReminder
    ? toIsoDateKarachi(lastReminder.created_at)
    : null;
  const remindedRecently =
    lastReminderDate !== null && diffDays(lastReminderDate, today) <= 3;

  const facts: ReminderFacts = {
    shopName: customer.shop_name,
    customerName: customer.name,
    balancePkr,
    oldestUnpaidDays: aging.oldestUnpaidDays,
    hasBrokenPromise,
    relationship: customer.relationship,
    paidOnTimeBefore,
    tone,
    language,
    lastReminderDate,
  };

  // Check AI cap; if exceeded, gracefully fall back to deterministic template instead of dead-ending
  const quota = await consumeAiDailyQuota(session.shopId, "reminder_draft", {
    now,
  });

  let draft;
  let usedFallback = false;

  if (!quota.allowed) {
    draft = buildDeterministicReminderTemplate(facts);
    usedFallback = true;
  } else {
    const geminiClient = deps?.geminiClient ?? new RealGeminiClient();
    const result = await draftReminder(facts, geminiClient);
    draft = result.draft;
    usedFallback = result.usedFallback;
  }

  // Log reminder draft to DB (scoped by session.shopId)
  await sql`
    INSERT INTO reminders (shop_id, customer_id, tone, language, body)
    VALUES (${session.shopId}, ${customerId}, ${tone}, ${language}, ${draft.message})
  `;

  const whatsappUrl = buildWhatsAppUrl({
    phone: customer.phone,
    text: draft.message,
  });

  return NextResponse.json({
    ...draft,
    whatsappUrl,
    usedFallback,
    remindedRecently,
    lastReminderDate,
  });
}

export async function POST(request: Request) {
  try {
    return await handleReminderDraft(request);
  } catch (err) {
    console.error("POST /api/reminders/draft error:", err);
    return NextResponse.json(
      { error: "Could not draft reminder." },
      { status: 500 }
    );
  }
}
