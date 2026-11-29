import { NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { getClientIp, setSessionCookie, verifyPin } from "@/lib/auth";
import { loginSchema } from "@/lib/schemas";
import {
  evaluateLockout,
  hashIp,
  LOGIN_LOCKOUT_WINDOW_MINUTES,
} from "@/lib/rateLimit";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid login details" },
        { status: 400 }
      );
    }

    const { phone, pin } = parsed.data;
    const sql = getSql();
    const now = new Date();
    const ipHash = hashIp(
      getClientIp(request),
      process.env.SESSION_SECRET ?? ""
    );

    // Check recent failed login attempts in the last 15 minutes
    const windowStartIso = new Date(
      now.getTime() - LOGIN_LOCKOUT_WINDOW_MINUTES * 60 * 1000
    ).toISOString();

    const failedRows = (await sql`
      SELECT created_at
      FROM login_attempts
      WHERE phone = ${phone}
        AND success = false
        AND created_at > ${windowStartIso}::timestamptz
      ORDER BY created_at ASC
    `) as { created_at: string }[];

    const lockout = evaluateLockout(
      failedRows.map((r) => r.created_at),
      now
    );

    if (lockout.locked) {
      const minutesLeft = Math.ceil(lockout.retryAfterSeconds / 60);
      return NextResponse.json(
        {
          error: `Too many wrong PIN attempts. Try again in ${minutesLeft} minute${minutesLeft === 1 ? "" : "s"}.`,
          retryAfterSeconds: lockout.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { "Retry-After": String(lockout.retryAfterSeconds) },
        }
      );
    }

    const shops = (await sql`
      SELECT id, name, owner_name, phone, pin_hash, is_demo
      FROM shops
      WHERE phone = ${phone}
      LIMIT 1
    `) as {
      id: string;
      name: string;
      owner_name: string;
      phone: string;
      pin_hash: string;
      is_demo: boolean;
    }[];

    const shop = shops[0];
    const valid = shop ? await verifyPin(pin, shop.pin_hash) : false;

    await sql`
      INSERT INTO login_attempts (phone, ip_hash, success)
      VALUES (${phone}, ${ipHash}, ${valid})
    `;

    if (!valid || !shop) {
      const nextRemaining = Math.max(0, lockout.remainingAttempts - 1);
      return NextResponse.json(
        {
          error:
            nextRemaining === 0
              ? "Incorrect PIN. Account is now locked for 15 minutes."
              : `Incorrect mobile number or PIN. ${nextRemaining} attempt${nextRemaining === 1 ? "" : "s"} remaining.`,
        },
        { status: 401 }
      );
    }

    await setSessionCookie({
      shopId: shop.id,
      shopName: shop.name,
      ownerName: shop.owner_name,
      phone: shop.phone,
      isDemo: shop.is_demo,
    });

    return NextResponse.json({
      shop: {
        id: shop.id,
        name: shop.name,
        ownerName: shop.owner_name,
        phone: shop.phone,
        isDemo: shop.is_demo,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Could not sign in. Please try again." },
      { status: 500 }
    );
  }
}
