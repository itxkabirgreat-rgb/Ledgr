import { NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { hashPin, setSessionCookie } from "@/lib/auth";
import { registerSchema } from "@/lib/schemas";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid registration details",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { shopName, ownerName, phone, pin, uiLanguage } = parsed.data;
    const sql = getSql();

    const existing = (await sql`
      SELECT id FROM shops WHERE phone = ${phone} LIMIT 1
    `) as { id: string }[];

    if (existing.length > 0) {
      return NextResponse.json(
        { error: "A shop with this mobile number is already registered." },
        { status: 409 }
      );
    }

    const pinHash = await hashPin(pin);

    const [shop] = (await sql`
      INSERT INTO shops (name, owner_name, phone, pin_hash, ui_language)
      VALUES (${shopName}, ${ownerName}, ${phone}, ${pinHash}, ${uiLanguage})
      RETURNING id, name, owner_name, phone, is_demo
    `) as {
      id: string;
      name: string;
      owner_name: string;
      phone: string;
      is_demo: boolean;
    }[];

    await setSessionCookie({
      shopId: shop.id,
      shopName: shop.name,
      ownerName: shop.owner_name,
      phone: shop.phone,
      isDemo: shop.is_demo,
    });

    return NextResponse.json(
      {
        shop: {
          id: shop.id,
          name: shop.name,
          ownerName: shop.owner_name,
          phone: shop.phone,
          isDemo: shop.is_demo,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json(
      { error: "Could not create shop. Please try again." },
      { status: 500 }
    );
  }
}
