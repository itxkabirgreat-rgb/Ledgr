import { createHash, randomBytes } from "node:crypto";
import { getSql, syncCustomerPromises } from "../lib/db";
import { hashPin } from "../lib/auth";
import { addDays, todayKarachi } from "../lib/dates";

export const DEMO_SHOP_NAME = "Demo Kiryana Store";
export const DEMO_OWNER_NAME = "Tariq Mahmood";
export const DEMO_SHOP_PHONE = "923001234567";
export const DEMO_SHOP_PIN = "1234";

interface SeedEntryDef {
  type: "credit" | "payment";
  amount: number;
  daysAgo: number;
  note: string;
  status?: "recorded" | "confirmed" | "disputed";
  promiseDaysAfterEntry?: number;
  pendingConfirmation?: boolean;
}

interface SeedCustomerDef {
  name: string;
  aliases: string[];
  phone: string | null;
  relationship: "new" | "regular" | "family";
  notes: string;
  entries: SeedEntryDef[];
}

/**
 * Fictional demo dataset (~60 entries across last 90 days, relative dates):
 * - Reliable payer (Tariq Butt)
 * - Chronic late payer (عمران شیخ)
 * - Brand-new customer (Bilal Ahmed)
 * - Customer with a disputed entry (ندیم قریشی)
 * - Open, broken, partial, kept-on-time, and kept-late promises
 * - 2 entries with pending confirmations
 */
function buildDemoCustomers(): SeedCustomerDef[] {
  return [
    {
      name: "Tariq Butt",
      aliases: ["Tariq", "Butt Sahab", "طارق بٹ"],
      phone: "923004112233",
      relationship: "regular",
      notes: "Reliable monthly payer — settles every salary week.",
      entries: [
        { type: "credit", amount: 2400, daysAgo: 84, note: "Atta 10kg, cooking oil 2L", status: "confirmed", promiseDaysAfterEntry: 7 },
        { type: "payment", amount: 2400, daysAgo: 78, note: "Cash received on time", status: "confirmed" },
        { type: "credit", amount: 1850, daysAgo: 62, note: "Cheeni 5kg, chai patti, daal", status: "confirmed", promiseDaysAfterEntry: 10 },
        { type: "payment", amount: 1850, daysAgo: 54, note: "Paid in full", status: "confirmed" },
        { type: "credit", amount: 3100, daysAgo: 35, note: "Monthly rashan pack", status: "confirmed", promiseDaysAfterEntry: 10 },
        { type: "payment", amount: 3100, daysAgo: 26, note: "Cash at counter", status: "confirmed" },
        { type: "credit", amount: 950, daysAgo: 4, note: "Doodh, anda, bread, soap", status: "recorded", promiseDaysAfterEntry: 10 },
      ],
    },
    {
      name: "عمران شیخ",
      aliases: ["Imran Sheikh", "Imran", "Sheikh Sahab"],
      phone: "923215551122",
      relationship: "regular",
      notes: "Often delays past promised date. Follow up gently.",
      entries: [
        { type: "credit", amount: 3500, daysAgo: 82, note: "Chawal 10kg, ghee 2kg, masala", status: "confirmed", promiseDaysAfterEntry: 7 },
        { type: "payment", amount: 1500, daysAgo: 66, note: "Partial cash", status: "recorded" },
        { type: "credit", amount: 2200, daysAgo: 52, note: "Atta 10kg, surf, shampoo", status: "recorded", promiseDaysAfterEntry: 10 },
        { type: "payment", amount: 2000, daysAgo: 40, note: "Cleared first bill late", status: "recorded" },
        { type: "credit", amount: 2800, daysAgo: 28, note: "Oil 3L, daal chana, cheeni", status: "recorded", promiseDaysAfterEntry: 7 },
        { type: "credit", amount: 1450, daysAgo: 12, note: "Biscuits, tea, milk packs", status: "recorded", promiseDaysAfterEntry: 5 },
      ],
    },
    {
      name: "Bilal Ahmed",
      aliases: ["Bilaal", "Bilal Ahmad", "بلال احمد"],
      phone: "923339876543",
      relationship: "new",
      notes: "Moved into street 4 last week.",
      entries: [
        { type: "credit", amount: 1200, daysAgo: 2, note: "Atta 5kg, milk, eggs", status: "recorded", promiseDaysAfterEntry: 7 },
      ],
    },
    {
      name: "ندیم قریشی",
      aliases: ["Nadeem Qureshi", "Nadeem", "Qureshi"],
      phone: "923017778899",
      relationship: "regular",
      notes: "Check disputed ghee entry before next credit.",
      entries: [
        { type: "credit", amount: 1900, daysAgo: 70, note: "Sugar, tea, flour", status: "confirmed", promiseDaysAfterEntry: 7 },
        { type: "payment", amount: 1900, daysAgo: 64, note: "Paid cash", status: "confirmed" },
        { type: "credit", amount: 2600, daysAgo: 30, note: "Cooking oil 5L tin", status: "confirmed", promiseDaysAfterEntry: 10 },
        { type: "payment", amount: 1600, daysAgo: 18, note: "Partial payment", status: "confirmed" },
        { type: "credit", amount: 1750, daysAgo: 8, note: "Ghee 2kg + spices (customer says 1kg)", status: "disputed", promiseDaysAfterEntry: 7 },
        { type: "credit", amount: 450, daysAgo: 1, note: "Bread, butter, cold drink", status: "recorded" },
      ],
    },
    {
      name: "Rashid Mehmood",
      aliases: ["Rashid", "Rashid Mahmood", "راشد محمود"],
      phone: "923451112244",
      relationship: "regular",
      notes: "Pays in weekly installments.",
      entries: [
        { type: "credit", amount: 4000, daysAgo: 75, note: "Full month groceries", status: "confirmed", promiseDaysAfterEntry: 15 },
        { type: "payment", amount: 2000, daysAgo: 65, note: "First installment", status: "confirmed" },
        { type: "payment", amount: 2000, daysAgo: 58, note: "Second installment", status: "confirmed" },
        { type: "credit", amount: 3000, daysAgo: 20, note: "Atta, rice, oil, pulses", status: "confirmed", promiseDaysAfterEntry: 25 },
        { type: "payment", amount: 1200, daysAgo: 9, note: "Partial towards open promise", status: "recorded" },
        { type: "credit", amount: 650, daysAgo: 0, note: "Tea, sugar, biscuits", status: "recorded", promiseDaysAfterEntry: 10 },
      ],
    },
    {
      name: "ساجد علی",
      aliases: ["Sajid Ali", "Sajid Aly", "Sajid"],
      phone: "923126664433",
      relationship: "regular",
      notes: "Works night shift at workshop.",
      entries: [
        { type: "credit", amount: 1600, daysAgo: 80, note: "Oil 2L, atta 5kg", status: "confirmed", promiseDaysAfterEntry: 7 },
        { type: "payment", amount: 1600, daysAgo: 68, note: "Paid 5 days late", status: "confirmed" },
        { type: "credit", amount: 2100, daysAgo: 45, note: "Grocery pack", status: "confirmed", promiseDaysAfterEntry: 10 },
        { type: "payment", amount: 2100, daysAgo: 36, note: "Paid on time", status: "confirmed" },
        { type: "credit", amount: 1350, daysAgo: 15, note: "Rice 5kg, daal", status: "recorded", promiseDaysAfterEntry: 10 },
        { type: "credit", amount: 850, daysAgo: 0, note: "Milk, eggs, detergent", status: "recorded", pendingConfirmation: true },
      ],
    },
    {
      name: "Kamran Malik",
      aliases: ["Kamran", "Malik Sahab", "کامران ملک"],
      phone: "923028889900",
      relationship: "regular",
      notes: "Prefers WhatsApp link for every entry.",
      entries: [
        { type: "credit", amount: 2500, daysAgo: 68, note: "Rashan items", status: "confirmed", promiseDaysAfterEntry: 10 },
        { type: "payment", amount: 2500, daysAgo: 60, note: "Paid cash", status: "confirmed" },
        { type: "credit", amount: 1950, daysAgo: 38, note: "Oil, flour, tea", status: "confirmed", promiseDaysAfterEntry: 10 },
        { type: "payment", amount: 1950, daysAgo: 29, note: "Settled", status: "confirmed" },
        { type: "credit", amount: 1650, daysAgo: 5, note: "Basmati rice 5kg, spices", status: "recorded", promiseDaysAfterEntry: 12 },
        { type: "credit", amount: 520, daysAgo: 0, note: "Cold drinks, snacks", status: "recorded", pendingConfirmation: true },
      ],
    },
    {
      name: "وقاص بٹ",
      aliases: ["Waqas Butt", "Waqas", "Vaqas"],
      phone: "923009998877",
      relationship: "family",
      notes: "Cousin — runs mobile shop next door.",
      entries: [
        { type: "credit", amount: 900, daysAgo: 88, note: "Tea, milk, biscuits", status: "confirmed" },
        { type: "payment", amount: 900, daysAgo: 81, note: "Settled", status: "confirmed" },
        { type: "credit", amount: 1400, daysAgo: 55, note: "Home groceries", status: "confirmed" },
        { type: "payment", amount: 1400, daysAgo: 48, note: "Settled", status: "confirmed" },
        { type: "credit", amount: 1100, daysAgo: 24, note: "Atta, sugar, soap", status: "recorded" },
        { type: "payment", amount: 600, daysAgo: 14, note: "Partial cash", status: "recorded" },
        { type: "credit", amount: 380, daysAgo: 3, note: "Tea & rusks for shop", status: "recorded" },
      ],
    },
    {
      name: "Faisal Nawaz",
      aliases: ["Faisal", "Faysal", "فیصل نواز"],
      phone: "923154443322",
      relationship: "regular",
      notes: "Usually pays on the 5th of each month.",
      entries: [
        { type: "credit", amount: 3200, daysAgo: 72, note: "Monthly kitchen items", status: "confirmed", promiseDaysAfterEntry: 14 },
        { type: "payment", amount: 3200, daysAgo: 59, note: "Paid on time", status: "confirmed" },
        { type: "credit", amount: 2700, daysAgo: 42, note: "Flour, ghee, pulses", status: "confirmed", promiseDaysAfterEntry: 14 },
        { type: "payment", amount: 2700, daysAgo: 27, note: "Paid 1 day late", status: "confirmed" },
        { type: "credit", amount: 2300, daysAgo: 16, note: "Oil 3L, rice 5kg, tea", status: "recorded", promiseDaysAfterEntry: 10 },
        { type: "credit", amount: 420, daysAgo: 0, note: "Eggs & milk", status: "recorded" },
      ],
    },
    {
      name: "آصف حسین",
      aliases: ["Asif Hussain", "Asif Husain", "Asif"],
      phone: "923312223344",
      relationship: "regular",
      notes: "Clean history, currently settled.",
      entries: [
        { type: "credit", amount: 1500, daysAgo: 86, note: "Atta, daal, oil", status: "confirmed", promiseDaysAfterEntry: 7 },
        { type: "payment", amount: 1500, daysAgo: 80, note: "Paid on time", status: "confirmed" },
        { type: "credit", amount: 2050, daysAgo: 50, note: "Groceries", status: "confirmed", promiseDaysAfterEntry: 10 },
        { type: "payment", amount: 2050, daysAgo: 42, note: "Paid on time", status: "confirmed" },
        { type: "credit", amount: 1250, daysAgo: 21, note: "Sugar, tea, soap", status: "confirmed", promiseDaysAfterEntry: 7 },
        { type: "payment", amount: 1250, daysAgo: 15, note: "Paid in full", status: "confirmed" },
        { type: "credit", amount: 600, daysAgo: 6, note: "Fruits & dry milk", status: "confirmed", promiseDaysAfterEntry: 5 },
        { type: "payment", amount: 600, daysAgo: 2, note: "Paid cash", status: "confirmed" },
      ],
    },
  ];
}

/**
 * Seeds (or resets) the fictional Demo Kiryana Store idempotently.
 * Returns the demo shop ID and counts.
 */
export async function seedDemoShop(options?: { reset?: boolean }): Promise<{
  shopId: string;
  created: boolean;
  customerCount: number;
  entryCount: number;
}> {
  const sql = getSql();
  const reset = options?.reset ?? false;
  const today = todayKarachi();

  const existing = (await sql`
    SELECT id, is_demo FROM shops WHERE phone = ${DEMO_SHOP_PHONE} LIMIT 1
  `) as { id: string; is_demo: boolean }[];

  let shopId: string;

  if (existing.length > 0) {
    shopId = existing[0].id;
    if (!reset) {
      const [{ count }] = (await sql`
        SELECT count(*)::int AS count FROM customers WHERE shop_id = ${shopId}
      `) as { count: number }[];

      if (count > 0) {
        const [{ ecount }] = (await sql`
          SELECT count(*)::int AS ecount FROM entries WHERE shop_id = ${shopId}
        `) as { ecount: number }[];
        return {
          shopId,
          created: false,
          customerCount: count,
          entryCount: ecount,
        };
      }
    } else {
      // Clean wipe of demo shop data (cascade handles child tables)
      await sql`DELETE FROM confirmations WHERE shop_id = ${shopId}`;
      await sql`DELETE FROM promises WHERE shop_id = ${shopId}`;
      await sql`DELETE FROM reminders WHERE shop_id = ${shopId}`;
      await sql`DELETE FROM entries WHERE shop_id = ${shopId}`;
      await sql`DELETE FROM customers WHERE shop_id = ${shopId}`;
      await sql`DELETE FROM ai_usage WHERE shop_id = ${shopId}`;
      await sql`
        UPDATE shops
        SET name = ${DEMO_SHOP_NAME},
            owner_name = ${DEMO_OWNER_NAME},
            ui_language = 'en',
            reminder_language = 'roman-ur',
            default_trial_limit_pkr = 2000,
            is_demo = true
        WHERE id = ${shopId}
      `;
    }
  } else {
    const pinHash = await hashPin(DEMO_SHOP_PIN);
    const [inserted] = (await sql`
      INSERT INTO shops (name, owner_name, phone, pin_hash, ui_language, reminder_language, default_trial_limit_pkr, is_demo)
      VALUES (${DEMO_SHOP_NAME}, ${DEMO_OWNER_NAME}, ${DEMO_SHOP_PHONE}, ${pinHash}, 'en', 'roman-ur', 2000, true)
      RETURNING id
    `) as { id: string }[];
    shopId = inserted.id;
  }

  const demoCustomers = buildDemoCustomers();
  let totalEntries = 0;

  for (const c of demoCustomers) {
    const [cust] = (await sql`
      INSERT INTO customers (shop_id, name, aliases, phone, relationship, notes)
      VALUES (${shopId}, ${c.name}, ${c.aliases}, ${c.phone}, ${c.relationship}, ${c.notes})
      RETURNING id
    `) as { id: string }[];

    for (const e of c.entries) {
      const occurredOn = addDays(today, -e.daysAgo);
      const status = e.status ?? "recorded";

      const [entryRow] = (await sql`
        INSERT INTO entries (shop_id, customer_id, type, amount_pkr, items, note, occurred_on, source, status)
        VALUES (${shopId}, ${cust.id}, ${e.type}, ${e.amount}, '[]'::jsonb, ${e.note}, ${occurredOn}::date, 'manual', ${status})
        RETURNING id
      `) as { id: string }[];

      totalEntries += 1;

      if (e.type === "credit" && typeof e.promiseDaysAfterEntry === "number") {
        const promisedDate = addDays(occurredOn, e.promiseDaysAfterEntry);
        await sql`
          INSERT INTO promises (shop_id, customer_id, entry_id, promised_date, promised_amount_pkr, status)
          VALUES (${shopId}, ${cust.id}, ${entryRow.id}, ${promisedDate}::date, ${e.amount}, 'open')
        `;
      }

      if (e.pendingConfirmation) {
        const rawToken = randomBytes(24).toString("hex");
        const tokenHash = createHash("sha256").update(rawToken).digest("hex");
        const expiresAt = `${addDays(today, 7)}T23:59:59+05:00`;
        await sql`
          INSERT INTO confirmations (shop_id, entry_id, token_hash, status, expires_at, sent_at)
          VALUES (${shopId}, ${entryRow.id}, ${tokenHash}, 'pending', ${expiresAt}::timestamptz, now())
        `;
      }
    }

    // Recompute exact FIFO promise statuses for this customer
    await syncCustomerPromises(shopId, cust.id);
  }

  return {
    shopId,
    created: true,
    customerCount: demoCustomers.length,
    entryCount: totalEntries,
  };
}

// Direct CLI execution: `npm run db:seed` or `npm run db:reset-demo`
const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].endsWith("seed.ts");

if (isDirectRun) {
  const shouldReset = process.argv.includes("--reset");
  seedDemoShop({ reset: shouldReset })
    .then((res) => {
      console.log(
        `Demo seed complete: shopId=${res.shopId}, created=${res.created}, customers=${res.customerCount}, entries=${res.entryCount}`
      );
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
