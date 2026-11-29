import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { getSql } from "@/lib/db";
import {
  computeConfirmationExpiry,
  generateConfirmationToken,
} from "@/lib/confirm";
import {
  buildConfirmationMessage,
  buildWhatsAppUrl,
  type ReminderLanguage,
} from "@/lib/whatsapp";

const createConfirmSchema = z
  .object({
    entryId: z.string().uuid("Invalid entry ID"),
  })
  .strict();

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createConfirmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const { entryId } = parsed.data;
    const sql = getSql();

    const rows = (await sql`
      SELECT e.id, e.type, e.amount_pkr, e.occurred_on::text AS occurred_on,
             e.status, c.phone AS customer_phone,
             s.name AS shop_name, s.reminder_language
      FROM entries e
      INNER JOIN customers c
        ON c.id = e.customer_id AND c.shop_id = ${session.shopId}
      INNER JOIN shops s
        ON s.id = e.shop_id
      WHERE e.id = ${entryId}
        AND e.shop_id = ${session.shopId}
      LIMIT 1
    `) as {
      id: string;
      type: "credit" | "payment";
      amount_pkr: number;
      occurred_on: string;
      status: string;
      customer_phone: string | null;
      shop_name: string;
      reminder_language: string;
    }[];

    const entry = rows[0];
    if (!entry) {
      return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    }

    if (entry.status !== "recorded") {
      return NextResponse.json(
        {
          error:
            entry.status === "void"
              ? "Cannot create a confirmation link for a voided entry."
              : `Entry is already ${entry.status}.`,
        },
        { status: 400 }
      );
    }

    // Generate 32-byte base64url token; store ONLY SHA-256 hash; rotate on resend
    const { rawToken, tokenHash } = generateConfirmationToken();
    const expiresAt = computeConfirmationExpiry();

    await sql`
      INSERT INTO confirmations (shop_id, entry_id, token_hash, status, expires_at, sent_at)
      VALUES (${session.shopId}, ${entry.id}, ${tokenHash}, 'pending', ${expiresAt}::timestamptz, now())
      ON CONFLICT (entry_id)
      DO UPDATE SET
        token_hash = EXCLUDED.token_hash,
        status = 'pending',
        expires_at = EXCLUDED.expires_at,
        sent_at = now(),
        responded_at = NULL,
        customer_note = NULL
    `;

    const baseUrl = (
      process.env.APP_URL ||
      new URL(request.url).origin
    ).replace(/\/$/, "");
    const url = `${baseUrl}/c/${rawToken}`;

    const lang: ReminderLanguage =
      entry.reminder_language === "ur" || entry.reminder_language === "en"
        ? entry.reminder_language
        : "roman-ur";

    const message = buildConfirmationMessage({
      shopName: entry.shop_name,
      amountPkr: entry.amount_pkr,
      type: entry.type,
      occurredOn: entry.occurred_on,
      url,
      language: lang,
    });

    const whatsappUrl = buildWhatsAppUrl({
      phone: entry.customer_phone,
      text: message,
    });

    return NextResponse.json({ url, whatsappUrl, expiresAt }, { status: 200 });
  } catch (err) {
    console.error("POST /api/confirm/create error:", err);
    return NextResponse.json(
      { error: "Could not create confirmation link." },
      { status: 500 }
    );
  }
}
