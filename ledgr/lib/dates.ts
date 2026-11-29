/**
 * Single source of truth for Asia/Karachi ("PKT", UTC+5) date logic.
 * Every time-dependent function accepts an optional `now: Date` so unit tests
 * are 100% deterministic and reproducible across timezones and ICU builds.
 */

export const KARACHI_TIMEZONE = "Asia/Karachi";

const karachiPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: KARACHI_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function formatKarachiYmd(date: Date): string {
  const parts = karachiPartsFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  if (!year || !month || !day) {
    throw new Error("Failed to format Asia/Karachi date parts");
  }
  return `${year}-${month}-${day}`;
}

/**
 * Returns today's calendar date in Asia/Karachi as "YYYY-MM-DD".
 */
export function todayKarachi(now: Date = new Date()): string {
  return formatKarachiYmd(now);
}

/**
 * Converts a Date or ISO date string to "YYYY-MM-DD" in Asia/Karachi.
 * If already "YYYY-MM-DD", returns it verbatim after basic validation.
 */
export function toIsoDateKarachi(input: Date | string): string {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Invalid date string: ${input}`);
    }
    return formatKarachiYmd(parsed);
  }
  return formatKarachiYmd(input);
}

/**
 * Parses a "YYYY-MM-DD" string into a UTC midnight Date for pure calendar math.
 */
function parseIsoDateUtc(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error(`Expected YYYY-MM-DD date, got: ${isoDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Adds (or subtracts) calendar days to a "YYYY-MM-DD" string.
 */
export function addDays(isoDate: string, days: number): string {
  const d = parseIsoDateUtc(isoDate);
  d.setUTCDate(d.getUTCDate() + Math.trunc(days));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Returns whole calendar days between two "YYYY-MM-DD" strings: (toIso - fromIso).
 * Positive when toIso is after fromIso.
 */
export function diffDays(fromIso: string, toIso: string): number {
  const fromMs = parseIsoDateUtc(fromIso).getTime();
  const toMs = parseIsoDateUtc(toIso).getTime();
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Formats a "YYYY-MM-DD" date for display in English or Urdu.
 */
export function formatDateDisplay(
  isoDate: string,
  lang: "en" | "ur" = "en"
): string {
  const d = parseIsoDateUtc(isoDate);
  return new Intl.DateTimeFormat(lang === "ur" ? "ur-PK" : "en-PK", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}
