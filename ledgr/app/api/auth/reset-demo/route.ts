import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { seedDemoShop } from "@/scripts/seed";

/**
 * Re-seeds the demo shop. Strictly refused (403) for non-demo shops.
 */
export async function POST() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sql = getSql();
    const rows = (await sql`
      SELECT id, is_demo FROM shops WHERE id = ${session.shopId} LIMIT 1
    `) as { id: string; is_demo: boolean }[];

    const shop = rows[0];
    if (!shop || !shop.is_demo || !session.isDemo) {
      return NextResponse.json(
        { error: "Reset is only allowed for demo shops." },
        { status: 403 }
      );
    }

    const result = await seedDemoShop({ reset: true });
    return NextResponse.json({
      ok: true,
      customerCount: result.customerCount,
      entryCount: result.entryCount,
    });
  } catch (err) {
    console.error("Reset demo error:", err);
    return NextResponse.json(
      { error: "Could not reset demo data." },
      { status: 500 }
    );
  }
}
