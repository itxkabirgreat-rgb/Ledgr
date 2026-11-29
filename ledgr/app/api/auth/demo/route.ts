import { NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { setSessionCookie } from "@/lib/auth";
import { DEMO_SHOP_PHONE, seedDemoShop } from "@/scripts/seed";

export async function POST() {
  try {
    const sql = getSql();

    let rows = (await sql`
      SELECT id, name, owner_name, phone, is_demo
      FROM shops
      WHERE phone = ${DEMO_SHOP_PHONE} AND is_demo = true
      LIMIT 1
    `) as {
      id: string;
      name: string;
      owner_name: string;
      phone: string;
      is_demo: boolean;
    }[];

    if (rows.length === 0) {
      await seedDemoShop({ reset: false });
      rows = (await sql`
        SELECT id, name, owner_name, phone, is_demo
        FROM shops
        WHERE phone = ${DEMO_SHOP_PHONE} AND is_demo = true
        LIMIT 1
      `) as typeof rows;
    }

    const shop = rows[0];
    if (!shop) {
      return NextResponse.json(
        { error: "Demo shop is not available." },
        { status: 500 }
      );
    }

    await setSessionCookie({
      shopId: shop.id,
      shopName: shop.name,
      ownerName: shop.owner_name,
      phone: shop.phone,
      isDemo: true,
    });

    return NextResponse.json({
      shop: {
        id: shop.id,
        name: shop.name,
        ownerName: shop.owner_name,
        phone: shop.phone,
        isDemo: true,
      },
    });
  } catch (err) {
    console.error("Demo login error:", err);
    return NextResponse.json(
      { error: "Could not start demo session." },
      { status: 500 }
    );
  }
}
