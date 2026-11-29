import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession, LANG_COOKIE_NAME } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { updateSettingsSchema } from "@/lib/schemas";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sql = getSql();
    const rows = (await sql`
      SELECT id, name, owner_name, phone, ui_language, reminder_language,
             default_trial_limit_pkr, is_demo
      FROM shops
      WHERE id = ${session.shopId}
      LIMIT 1
    `) as {
      id: string;
      name: string;
      owner_name: string;
      phone: string;
      ui_language: "en" | "ur";
      reminder_language: string;
      default_trial_limit_pkr: number;
      is_demo: boolean;
    }[];

    if (rows.length === 0) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    return NextResponse.json({ shop: rows[0] });
  } catch (err) {
    console.error("GET /api/shop/settings error:", err);
    return NextResponse.json(
      { error: "Could not load settings." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid settings" },
        { status: 400 }
      );
    }

    const sql = getSql();
    const existing = (await sql`
      SELECT ui_language, reminder_language, default_trial_limit_pkr
      FROM shops
      WHERE id = ${session.shopId}
      LIMIT 1
    `) as {
      ui_language: "en" | "ur";
      reminder_language: string;
      default_trial_limit_pkr: number;
    }[];

    if (existing.length === 0) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    const current = existing[0];
    const nextUiLang = parsed.data.uiLanguage ?? current.ui_language;
    const nextReminderLang =
      parsed.data.reminderLanguage ?? current.reminder_language;
    const nextLimit =
      parsed.data.defaultTrialLimitPkr ?? current.default_trial_limit_pkr;

    const [updated] = await sql`
      UPDATE shops
      SET ui_language = ${nextUiLang},
          reminder_language = ${nextReminderLang},
          default_trial_limit_pkr = ${nextLimit}
      WHERE id = ${session.shopId}
      RETURNING id, name, owner_name, phone, ui_language, reminder_language, default_trial_limit_pkr, is_demo
    `;

    if (parsed.data.uiLanguage) {
      const cookieStore = await cookies();
      cookieStore.set(LANG_COOKIE_NAME, nextUiLang, {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
      });
    }

    return NextResponse.json({ shop: updated });
  } catch (err) {
    console.error("PATCH /api/shop/settings error:", err);
    return NextResponse.json(
      { error: "Could not save settings." },
      { status: 500 }
    );
  }
}
