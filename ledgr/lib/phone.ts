/**
 * Pakistani mobile phone normalization and formatting.
 * Canonical DB storage format: "92XXXXXXXXXX" (12 digits, e.g. "923001234567").
 * Accepts 03XX..., +923XX..., 923XX..., 00923XX... with spaces, dashes, or parentheses.
 */

const PAKISTAN_MOBILE_REGEX = /^923\d{9}$/;

/**
 * Normalizes a Pakistani mobile phone input to canonical "92XXXXXXXXXX".
 * Returns null if the input is not a valid Pakistani mobile number.
 */
export function normalizePakistanPhone(raw: string): string | null {
  if (!raw || typeof raw !== "string") return null;

  // Convert Urdu/Arabic-Indic digits (۰-۹, ٠-٩) to ASCII digits first
  const ascii = raw
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));

  // Keep digits only
  const digits = ascii.replace(/\D/g, "");

  let normalized = "";
  if (digits.startsWith("0092")) {
    normalized = digits.slice(2);
  } else if (digits.startsWith("92")) {
    normalized = digits;
  } else if (digits.startsWith("03") && digits.length === 11) {
    normalized = `92${digits.slice(1)}`;
  } else if (digits.startsWith("3") && digits.length === 10) {
    normalized = `92${digits}`;
  } else {
    return null;
  }

  return PAKISTAN_MOBILE_REGEX.test(normalized) ? normalized : null;
}

export function isValidPakistanPhone(raw: string): boolean {
  return normalizePakistanPhone(raw) !== null;
}

/**
 * Formats canonical "923001234567" as "+92 300 1234567".
 */
export function formatPhoneDisplay(canonical: string | null | undefined): string {
  if (!canonical) return "";
  const norm = normalizePakistanPhone(canonical);
  if (!norm) return canonical;
  return `+${norm.slice(0, 2)} ${norm.slice(2, 5)} ${norm.slice(5)}`;
}
