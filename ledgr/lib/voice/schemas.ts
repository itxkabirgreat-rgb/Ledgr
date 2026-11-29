import { z } from "zod";

export const dateExprSchema = z
  .object({
    kind: z.enum([
      "none",
      "offset_days",
      "weekday",
      "month_day",
      "end_of_month",
      "absolute",
      "unclear",
    ]),
    offset_days: z.number().int().min(-60).max(400).optional(),
    weekday: z.number().int().min(1).max(7).optional(),
    day_of_month: z.number().int().min(1).max(31).optional(),
    month: z.number().int().min(1).max(12).optional(),
    year: z.number().int().min(2020).max(2100).optional(),
    iso: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .strict();

export const parseItemSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    qty: z.number().positive().nullable(),
    unit: z.string().trim().max(40).nullable(),
  })
  .strict();

export const parsePromiseSchema = z
  .object({
    expr: dateExprSchema,
    phrase: z.string().trim().max(120).nullable(),
  })
  .strict();

export const parseConfidenceSchema = z
  .object({
    customer: z.number().min(0).max(1),
    amount: z.number().min(0).max(1),
    date: z.number().min(0).max(1),
    intent: z.number().min(0).max(1),
  })
  .strict();

export const parseResultSchema = z
  .object({
    language_detected: z.enum(["ur", "pa", "roman-ur", "en", "mixed"]),
    transcript: z.string().max(1000),
    intent: z.enum([
      "add_credit",
      "add_payment",
      "set_promise",
      "query",
      "unknown",
    ]),
    customer_name: z.string().trim().max(120).nullable(),
    items: z.array(parseItemSchema).max(30),
    amount_pkr: z.number().int().min(1).max(1_000_000).nullable(),
    occurred_on: dateExprSchema,
    promise: parsePromiseSchema.nullable(),
    note: z.string().trim().max(300).nullable(),
    confidence: parseConfidenceSchema,
    needs_review_fields: z.array(z.string().max(40)).max(15),
    clarifying_question: z.string().trim().max(240).nullable(),
  })
  .strict();

export type ParseResult = z.infer<typeof parseResultSchema>;

/**
 * Request schema for POST /api/voice/parse:
 * Exactly one of audio_base64 or text is required.
 */
export const voiceParseRequestSchema = z
  .object({
    audio_base64: z.string().min(1).optional(),
    text: z.string().trim().min(1, "Enter a sentence to parse").max(500, "Text must be 500 characters or less").optional(),
  })
  .strict()
  .refine(
    (val) => Boolean(val.audio_base64) !== Boolean(val.text),
    {
      message: "Provide exactly one of audio_base64 or text.",
    }
  );
