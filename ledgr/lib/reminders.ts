import { z } from "zod";
import { formatPKR } from "./balance";
import type { GeminiClient } from "./gemini";
import type { ReminderLanguage } from "./whatsapp";

export type ReminderTone = "soft" | "neutral" | "firm";
export type CustomerRelationship = "new" | "regular" | "family";

export const REMINDER_MAX_LENGTH = 280;

export const reminderDraftSchema = z
  .object({
    message: z.string().trim().min(5).max(500),
    alt_message: z.string().trim().min(5).max(500),
    shopkeeper_note: z.string().trim().max(240),
  })
  .strict();

export type ReminderDraft = z.infer<typeof reminderDraftSchema>;

export interface ReminderFacts {
  shopName: string;
  customerName: string;
  balancePkr: number;
  oldestUnpaidDays: number | null;
  hasBrokenPromise: boolean;
  relationship: CustomerRelationship;
  paidOnTimeBefore: boolean;
  tone: ReminderTone;
  language: ReminderLanguage;
  lastReminderDate: string | null;
}

/**
 * Safety deny-lists across Roman Urdu, Urdu script, and English:
 * Blocks threats, shaming, legal-action, religious-pressure, and third-party exposure wording.
 */
const FORBIDDEN_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /\b(police|court|lawyer|legal|lawsuit|sue|arrest|fir|thana|adalat|wakeel|kanooni|qanooni)\b/i, reason: "legal_or_threat" },
  { pattern: /\b(shame|shameless|dishonest|cheat|thief|liar|chor|beizzat|beizzati|sharam|besharam|badnam|zalim)\b/i, reason: "shaming" },
  { pattern: /\b(haram|gunah|qayamat|allah will punish|sin|hell|jahannam|azab)\b/i, reason: "religious_pressure" },
  { pattern: /\b(neighbor|neighbour|mohalla|padosi|family ko bata|sab ko bata|ghar walon|boss|employer)\b/i, reason: "third_party_mention" },
  { pattern: /(پولیس|عدالت|تھانہ|وکیل|قانونی|شرم|بے عزت|بےعزت|چور|جھوٹا|حرام|گناہ|قیامت|عذاب|محلہ|پڑوسی|گھر والوں)/, reason: "urdu_prohibited" },
];

export interface ReminderValidationResult {
  valid: boolean;
  reasons: string[];
}

export function validateReminderMessage(
  message: string,
  exactFormattedAmount: string
): ReminderValidationResult {
  const reasons: string[] = [];
  const trimmed = message.trim();

  if (!trimmed) {
    reasons.push("empty_message");
  }
  if (trimmed.length > REMINDER_MAX_LENGTH) {
    reasons.push("exceeds_280_chars");
  }
  if (!trimmed.includes(exactFormattedAmount)) {
    reasons.push("missing_exact_amount");
  }

  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.pattern.test(trimmed)) {
      reasons.push(rule.reason);
    }
  }

  return {
    valid: reasons.length === 0,
    reasons,
  };
}

/**
 * Deterministic, always-safe template fallback per tone and language.
 * Uses polite honorifics for 'family'/'new' relationships and includes exact formatted amount.
 */
export function buildDeterministicReminderTemplate(
  facts: ReminderFacts
): ReminderDraft {
  const exactAmount = formatPKR(facts.balancePkr, {
    lang: facts.language === "ur" ? "ur" : "en",
  });
  const needsHonorific =
    facts.relationship === "family" || facts.relationship === "new";

  const effectiveTone: ReminderTone =
    facts.paidOnTimeBefore && facts.tone === "firm" ? "neutral" : facts.tone;

  if (facts.language === "ur") {
    const nameWithTitle = needsHonorific
      ? `${facts.customerName} صاحب`
      : facts.customerName;

    const byTone: Record<ReminderTone, [string, string]> = {
      soft: [
        `السلام علیکم ${nameWithTitle}، امید ہے آپ خیریت سے ہوں گے۔ ${facts.shopName} پر آپ کا ${exactAmount} حساب باقی ہے۔ جب آسانی ہو تشریف لے آئیں۔ شکریہ۔`,
        `السلام علیکم ${nameWithTitle}، ${facts.shopName} سے عرض ہے کہ ${exactAmount} واجب الادا ہیں۔ سہولت کے مطابق ادا کر دیجیے گا۔ شکریہ۔`,
      ],
      neutral: [
        `السلام علیکم ${nameWithTitle}، ${facts.shopName} پر آپ کا بقایا ${exactAmount} ہے۔ براہ کرم جلد حساب کلیئر کر دیں۔ شکریہ۔`,
        `السلام علیکم ${nameWithTitle}، یاددہانی ہے کہ ${facts.shopName} کا ${exactAmount} باقی ہے۔ مہربانی کر کے جلد ادائیگی کر دیں۔`,
      ],
      firm: [
        `السلام علیکم ${nameWithTitle}، ${facts.shopName} پر ${exactAmount} کافی دنوں سے باقی ہیں۔ براہ کرم اس ہفتے حساب ضرور مکمل کر دیں۔ شکریہ۔`,
        `السلام علیکم ${nameWithTitle}، ${facts.shopName} کا بقایا ${exactAmount} جلد از جلد ادا کرنا ضروری ہے۔ براہ کرم آج یا کل تشریف لائیں۔`,
      ],
    };

    const [message, alt_message] = byTone[effectiveTone];
    return {
      message: message.slice(0, REMINDER_MAX_LENGTH),
      alt_message: alt_message.slice(0, REMINDER_MAX_LENGTH),
      shopkeeper_note: facts.paidOnTimeBefore
        ? "Customer has a history of paying on time; kept tone polite."
        : "Prepared from verified shop balance.",
    };
  }

  if (facts.language === "en") {
    const nameWithTitle = needsHonorific
      ? `${facts.customerName} Sahab`
      : facts.customerName;

    const byTone: Record<ReminderTone, [string, string]> = {
      soft: [
        `Salam ${nameWithTitle}, hope you are well. A gentle reminder that your balance at ${facts.shopName} is ${exactAmount}. Please settle whenever convenient. Thank you.`,
        `Salam ${nameWithTitle}, just a polite note from ${facts.shopName} regarding your ${exactAmount} balance. Thank you for your continued trust.`,
      ],
      neutral: [
        `Salam ${nameWithTitle}, this is a reminder from ${facts.shopName} that ${exactAmount} is currently due. Please clear the balance soon. Thank you.`,
        `Salam ${nameWithTitle}, your pending balance at ${facts.shopName} is ${exactAmount}. Kindly settle it at your earliest convenience.`,
      ],
      firm: [
        `Salam ${nameWithTitle}, your balance of ${exactAmount} at ${facts.shopName} has been overdue. Please visit and settle the account this week. Thank you.`,
        `Salam ${nameWithTitle}, please prioritize clearing your overdue balance of ${exactAmount} at ${facts.shopName} at your earliest.`,
      ],
    };

    const [message, alt_message] = byTone[effectiveTone];
    return {
      message: message.slice(0, REMINDER_MAX_LENGTH),
      alt_message: alt_message.slice(0, REMINDER_MAX_LENGTH),
      shopkeeper_note: facts.paidOnTimeBefore
        ? "Kept tone respectful based on prior on-time payments."
        : "Prepared from verified shop balance.",
    };
  }

  // Default: roman-ur
  const nameWithTitle = needsHonorific
    ? `${facts.customerName} Sahab`
    : `${facts.customerName} bhai`;

  const byTone: Record<ReminderTone, [string, string]> = {
    soft: [
      `Assalam-o-Alaikum ${nameWithTitle}, umeed hai aap khairiyat se honge. ${facts.shopName} par aap ka ${exactAmount} hisaab baaki hai. Jab sahulat ho ada kar dein. Shukriya.`,
      `Salam ${nameWithTitle}, ${facts.shopName} se guzarish hai ke ${exactAmount} baaki hain. Aasani se jab waqt mile clear kar dijiye ga. Shukriya.`,
    ],
    neutral: [
      `Assalam-o-Alaikum ${nameWithTitle}, ${facts.shopName} par aap ka ${exactAmount} baaki hai. Meherbani farma kar jald hisaab clear kar dein. Shukriya.`,
      `Salam ${nameWithTitle}, yaad-dehani hai ke ${facts.shopName} ka ${exactAmount} wajib-ul-ada hai. Baraye meherbani jald ada kar dein.`,
    ],
    firm: [
      `Assalam-o-Alaikum ${nameWithTitle}, ${facts.shopName} par ${exactAmount} kaafi dino se baaki hain. Baraye meherbani is hafte zaroor hisaab clear kar dein. Shukriya.`,
      `Salam ${nameWithTitle}, ${facts.shopName} ka baqaya ${exactAmount} jald clear karna zaroori hai. Meherbani kar ke aaj ya kal tashreef layein.`,
    ],
  };

  const [message, alt_message] = byTone[effectiveTone];
  return {
    message: message.slice(0, REMINDER_MAX_LENGTH),
    alt_message: alt_message.slice(0, REMINDER_MAX_LENGTH),
    shopkeeper_note: facts.paidOnTimeBefore
      ? "Customer has paid on time before; kept tone calm."
      : "Prepared from verified shop balance.",
  };
}

/**
 * Drafts a tone-aware reminder via Gemini with strict post-checks (<= 280 chars,
 * exact server amount, zero threats/shaming/legal/religious/third-party words).
 * Regenerates once on violation; falls back to deterministic template if still invalid or AI fails.
 */
export async function draftReminder(
  facts: ReminderFacts,
  geminiClient: GeminiClient
): Promise<{ draft: ReminderDraft; usedFallback: boolean }> {
  const exactAmount = formatPKR(facts.balancePkr, {
    lang: facts.language === "ur" ? "ur" : "en",
  });

  const systemInstruction = [
    "You draft respectful WhatsApp payment reminders for a Pakistani kiryana shopkeeper.",
    "Return ONLY valid JSON: { \"message\": string, \"alt_message\": string, \"shopkeeper_note\": string }.",
    "STRICT RULES:",
    `- Both message and alt_message MUST be <= ${REMINDER_MAX_LENGTH} characters.`,
    `- Both MUST include the exact amount string verbatim: "${exactAmount}".`,
    "- NEVER use threats, shaming, legal-action words (police/court/case), religious pressure (haram/gunah/qayamat), or mention third parties (family/neighbors/mohalla).",
    `- Language: ${facts.language} (roman-ur = Roman Urdu, ur = Urdu script, en = English).`,
    `- Tone: ${facts.tone}. If relationship is 'family' or 'new', use polite honorifics (Sahab/Ji/صاحب). If paidOnTimeBefore is true, keep wording extra respectful.`,
  ].join("\n");

  const factsText = JSON.stringify({
    shopName: facts.shopName,
    customerName: facts.customerName,
    exactAmount,
    oldestUnpaidDays: facts.oldestUnpaidDays,
    hasBrokenPromise: facts.hasBrokenPromise,
    relationship: facts.relationship,
    paidOnTimeBefore: facts.paidOnTimeBefore,
    tone: facts.tone,
    language: facts.language,
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const promptText =
      attempt === 0
        ? `Draft a reminder using ONLY these verified facts:\n${factsText}`
        : `Your previous draft violated safety, length (<=280), or exact amount ("${exactAmount}") rules. Rewrite cleanly using ONLY these facts:\n${factsText}`;

    const res = await geminiClient.generateJson({
      systemInstruction,
      text: promptText,
      schema: reminderDraftSchema,
    });

    if (!res.ok) {
      break;
    }

    const v1 = validateReminderMessage(res.data.message, exactAmount);
    const v2 = validateReminderMessage(res.data.alt_message, exactAmount);
    if (v1.valid && v2.valid) {
      return { draft: res.data, usedFallback: false };
    }
  }

  return {
    draft: buildDeterministicReminderTemplate(facts),
    usedFallback: true,
  };
}
