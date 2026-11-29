import { z } from "zod";
import { normalizePakistanPhone } from "./phone";

const phoneSchema = z
  .string()
  .trim()
  .min(10, "Enter a valid Pakistani mobile number")
  .transform((val, ctx) => {
    const normalized = normalizePakistanPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: "Use a valid Pakistani mobile number (e.g. 0300 1234567)",
      });
      return z.NEVER;
    }
    return normalized;
  });

const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val, ctx) => {
    if (!val) return null;
    const normalized = normalizePakistanPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: "Use a valid Pakistani mobile number (e.g. 0300 1234567)",
      });
      return z.NEVER;
    }
    return normalized;
  });

const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,6}$/, "PIN must be 4 to 6 digits");

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

export const registerSchema = z.object({
  shopName: z.string().trim().min(2, "Shop name is required").max(80),
  ownerName: z.string().trim().min(2, "Owner name is required").max(80),
  phone: phoneSchema,
  pin: pinSchema,
  uiLanguage: z.enum(["en", "ur"]).optional().default("en"),
});

export const loginSchema = z.object({
  phone: phoneSchema,
  pin: pinSchema,
});

export const createCustomerSchema = z.object({
  name: z.string().trim().min(1, "Customer name is required").max(80),
  aliases: z.array(z.string().trim().min(1).max(60)).max(10).optional().default([]),
  phone: optionalPhoneSchema,
  relationship: z.enum(["new", "regular", "family"]).optional().default("regular"),
  notes: z.string().trim().max(300).optional().default(""),
});

export const updateCustomerSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  aliases: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  phone: optionalPhoneSchema,
  relationship: z.enum(["new", "regular", "family"]).optional(),
  notes: z.string().trim().max(300).optional(),
  archived: z.boolean().optional(),
});

const entryItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  qty: z.number().positive().nullable().optional().default(null),
  unit: z.string().trim().max(40).nullable().optional().default(null),
});

export const createEntrySchema = z.object({
  customerId: z.string().uuid("Invalid customer ID"),
  type: z.enum(["credit", "payment"]),
  amountPkr: z
    .number()
    .int("Amount must be a whole PKR integer")
    .positive("Amount must be greater than 0")
    .max(1_000_000, "Amount must be between Rs 1 and Rs 1,000,000"),
  note: z.string().trim().max(300).optional().default(""),
  occurredOn: isoDateSchema.optional(),
  promisedDate: isoDateSchema.optional().nullable(),
  // Phase 2 additive fields (optional so Phase 1 callers remain 100% compatible)
  clientRequestId: z.string().uuid().optional().nullable(),
  source: z.enum(["voice", "text", "manual", "import"]).optional().default("manual"),
  items: z.array(entryItemSchema).max(30).optional().default([]),
  rawTranscript: z.string().max(1000).optional().nullable(),
  confidence: z
    .object({
      customer: z.number().min(0).max(1),
      amount: z.number().min(0).max(1),
      date: z.number().min(0).max(1),
      intent: z.number().min(0).max(1),
    })
    .optional()
    .nullable(),
});

export const updateSettingsSchema = z.object({
  defaultTrialLimitPkr: z
    .number()
    .int()
    .min(0)
    .max(5_000_000)
    .optional(),
  uiLanguage: z.enum(["en", "ur"]).optional(),
  reminderLanguage: z.enum(["roman-ur", "ur", "en"]).optional(),
});

export const uuidSchema = z.string().uuid();
