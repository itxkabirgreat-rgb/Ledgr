import { formatPKR } from "./balance";
import { normalizePakistanPhone } from "./phone";

export type ReminderLanguage = "roman-ur" | "ur" | "en";

const MAX_WHATSAPP_TEXT_LENGTH = 800;

/**
 * Builds a properly URL-encoded wa.me share link.
 * - If a valid Pakistani phone is provided, opens chat directly: https://wa.me/92XXXXXXXXXX?text=...
 * - Otherwise opens contact picker: https://wa.me/?text=...
 */
export function buildWhatsAppUrl(options: {
  phone?: string | null;
  text: string;
}): string {
  const trimmed = options.text.trim().slice(0, MAX_WHATSAPP_TEXT_LENGTH);
  const encoded = encodeURIComponent(trimmed);
  const normalizedPhone = options.phone
    ? normalizePakistanPhone(options.phone)
    : null;

  if (normalizedPhone) {
    return `https://wa.me/${normalizedPhone}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

/**
 * Builds a polite, prefilled confirmation-link message in the shop's reminder language.
 */
export function buildConfirmationMessage(options: {
  shopName: string;
  amountPkr: number;
  type: "credit" | "payment";
  occurredOn: string;
  url: string;
  language: ReminderLanguage;
}): string {
  const amt = formatPKR(options.amountPkr, {
    lang: options.language === "ur" ? "ur" : "en",
  });

  let msg: string;
  if (options.language === "ur") {
    const kind = options.type === "credit" ? "ادھار" : "وصولی";
    msg = `السلام علیکم، ${options.shopName} پر ${options.occurredOn} کو ${amt} (${kind}) درج کیا گیا ہے۔ براہ کرم تصدیق کریں: ${options.url}`;
  } else if (options.language === "en") {
    const kind = options.type === "credit" ? "credit" : "payment";
    msg = `Salam, ${options.shopName} recorded ${amt} (${kind}) on ${options.occurredOn}. Please confirm here: ${options.url}`;
  } else {
    const kind = options.type === "credit" ? "udhaar" : "wasooli";
    msg = `Assalam-o-Alaikum, ${options.shopName} par ${options.occurredOn} ko ${amt} (${kind}) likha gaya hai. Meherbani farma kar tasdeeq kar dein: ${options.url}`;
  }

  return msg.slice(0, MAX_WHATSAPP_TEXT_LENGTH);
}
