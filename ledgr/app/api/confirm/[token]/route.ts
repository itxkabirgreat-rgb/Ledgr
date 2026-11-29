import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp } from "@/lib/auth";
import { getSql } from "@/lib/db";
import {
  hashConfirmationToken,
  isValidConfirmationTokenFormat,
} from "@/lib/confirm";
import { checkPublicRateLimit } from "@/lib/publicRateLimit";

const confirmResponseSchema = z
  .object({
    response: z.enum(["confirmed", "disputed"]),
    note: z.string().trim().max(200, "Note must be 200 characters or less").optional().nullable(),
  })
  .strict();

// Identical generic body for unknown, malformed, expired, and voided-entry tokens
const GENERIC_INVALID_BODY = {
  error: "This confirmation link is invalid or has expired.",
};

interface RouteContext {
  params: Promise<{ token: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    // Public endpoint: rate limit per IP hash via public_rate
    // VERIFY: Vercel passes client IP in x-forwarded-for / x-real-ip headers
    const ip = getClientIp(request);
    const rate = await checkPublicRateLimit({ ip, scope: "confirm_post" });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please wait a few minutes and try again." },
        {
          status: 429,
          headers: {
            "Retry-After": String(rate.retryAfterSeconds),
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const { token } = await context.params;
    if (!isValidConfirmationTokenFormat(token)) {
      return NextResponse.json(GENERIC_INVALID_BODY, {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const body = await request.json().catch(() => null);
    const parsed = confirmResponseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid response payload." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const tokenHash = hashConfirmationToken(token);
    const sql = getSql();

    const rows = (await sql`
      SELECT c.id, c.shop_id, c.entry_id, c.status, c.expires_at,
             e.status AS entry_status
      FROM confirmations c
      INNER JOIN entries e
        ON e.id = c.entry_id AND e.shop_id = c.shop_id
      WHERE c.token_hash = ${tokenHash}
      LIMIT 1
    `) as {
      id: string;
      shop_id: string;
      entry_id: string;
      status: "pending" | "confirmed" | "disputed" | "expired";
      expires_at: string;
      entry_status: "recorded" | "confirmed" | "disputed" | "void";
    }[];

    const record = rows[0];
    if (!record) {
      return NextResponse.json(GENERIC_INVALID_BODY, {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const isExpired =
      record.status === "expired" ||
      new Date(record.expires_at).getTime() < Date.now();
    const isVoided = record.entry_status === "void";

    if (isExpired || isVoided) {
      return NextResponse.json(GENERIC_INVALID_BODY, {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }

    // One response only: second attempt returns 409
    if (record.status === "confirmed" || record.status === "disputed") {
      return NextResponse.json(
        { error: "This entry has already been responded to." },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { response, note } = parsed.data;
    const cleanNote = note ? note.trim() : null;

    // Atomic Neon HTTP batched transaction: update both confirmations and entries.status together
    // VERIFY: Neon HTTP sql.transaction() rolls back both statements if either fails
    // (https://neon.com/docs/serverless/serverless-driver)
    await sql.transaction([
      sql`
        UPDATE confirmations
        SET status = ${response},
            responded_at = now(),
            customer_note = ${cleanNote}
        WHERE id = ${record.id}
          AND shop_id = ${record.shop_id}
          AND status = 'pending'
      `,
      sql`
        UPDATE entries
        SET status = ${response}
        WHERE id = ${record.entry_id}
          AND shop_id = ${record.shop_id}
          AND status != 'void'
      `,
    ]);

    return NextResponse.json(
      { ok: true, status: response },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("POST /api/confirm/[token] error:", err instanceof Error ? err.name : "Error");
    return NextResponse.json(
      { error: "Could not save your response. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
