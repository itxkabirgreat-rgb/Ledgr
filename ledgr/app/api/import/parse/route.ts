import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { getShopCustomersForVoice, getSql } from "@/lib/db";
import { consumeAiDailyQuota, RealGeminiClient } from "@/lib/gemini";
import {
  buildBahiKhataImportPrompt,
  importParseModelOutputSchema,
  processImportedRows,
  type ExistingEntryFingerprint,
} from "@/lib/import";

export const maxDuration = 45;

const MAX_IMAGES = 3;
const MAX_IMAGE_BASE64_LEN = 1_700_000; // ~1.2 MB binary JPEG
const MAX_TOTAL_BODY_BYTES = 4_200_000; // Safely under Vercel 4.5 MB limit

const importParseRequestSchema = z
  .object({
    images: z
      .array(
        z
          .object({
            mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
            data: z.string().min(32).max(MAX_IMAGE_BASE64_LEN),
          })
          .strict()
      )
      .min(1, "Upload at least one ledger photo")
      .max(MAX_IMAGES, "Up to 3 photos per import"),
    pageYear: z.number().int().min(2020).max(2100).optional(),
  })
  .strict();

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rawText = await request.text().catch(() => "");
    if (Buffer.byteLength(rawText, "utf8") > MAX_TOTAL_BODY_BYTES) {
      return NextResponse.json(
        { error: "Photos too large. Compress images to under 1.2 MB each (max 3)." },
        { status: 413 }
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const parsed = importParseRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid image upload." },
        { status: 400 }
      );
    }

    const now = new Date();
    const quota = await consumeAiDailyQuota(session.shopId, "import_parse", { now });
    if (!quota.allowed) {
      return NextResponse.json(
        { error: "Daily AI photo import limit reached. You can add entries manually." },
        { status: 429 }
      );
    }

    const gemini = new RealGeminiClient({ timeoutMs: 35_000 });
    const aiRes = await gemini.generateJson({
      systemInstruction: buildBahiKhataImportPrompt(),
      images: parsed.data.images,
      text: "Extract all visible handwritten ledger rows and any page total into JSON.",
      schema: importParseModelOutputSchema,
    });

    if (!aiRes.ok) {
      const status =
        aiRes.error.kind === "rate"
          ? 429
          : aiRes.error.kind === "timeout"
            ? 504
            : 503;
      return NextResponse.json({ error: aiRes.error.message }, { status });
    }

    const sql = getSql();
    const [knownCustomers, rawExisting] = await Promise.all([
      getShopCustomersForVoice(session.shopId),
      sql`
        SELECT customer_id, amount_pkr, occurred_on::text AS occurred_on
        FROM entries
        WHERE shop_id = ${session.shopId}
          AND status != 'void'
        ORDER BY occurred_on DESC
        LIMIT 500
      `,
    ]);

    const existingEntries: ExistingEntryFingerprint[] = (
      rawExisting as {
        customer_id: string;
        amount_pkr: number;
        occurred_on: string;
      }[]
    ).map((r) => ({
      customerId: r.customer_id,
      amountPkr: r.amount_pkr,
      occurredOn: r.occurred_on,
    }));

    const processed = processImportedRows({
      modelOutput: aiRes.data,
      knownCustomers,
      existingEntries,
      pageYear: parsed.data.pageYear,
      now,
    });

    return NextResponse.json(processed, { status: 200 });
  } catch (err) {
    console.error("POST /api/import/parse error:", err instanceof Error ? err.name : "Error");
    return NextResponse.json(
      { error: "Could not read ledger photo. Please try a clearer photo or enter manually." },
      { status: 500 }
    );
  }
}
