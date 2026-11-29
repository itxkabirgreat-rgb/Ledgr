/**
 * Single source of truth for Asia/Karachi ("PKT", UTC+5) date logic.
 * Every time-dependent function accepts an optional `now: Date` so unit tests
 * are 100% deterministic and reproducible across timezones and ICU builds.
 */

export const KARACHI_TIMEZONE = "Asia/Karachi";

export interface DateExpr {
  kind:
    | "none"
    | "offset_days"
    | "weekday"
    | "month_day"
    | "end_of_month"
    | "absolute"
    | "unclear";
  offset_days?: number;
  weekday?: number; // ISO 1=Monday .. 7=Sunday
  day_of_month?: number; // 1..31
  month?: number; // 1..12
  year?: number;
  iso?: string; // YYYY-MM-DD
}

export interface ResolvedDate {
  iso: string | null;
  flagged: boolean;
  reason?: string;
}

const karachiPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: KARACHI_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const karachiWeekdayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: KARACHI_TIMEZONE,
  weekday: "long",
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
 * Returns the weekday name (e.g. "Monday") in Asia/Karachi.
 */
export function weekdayNameKarachi(now: Date = new Date()): string {
  return karachiWeekdayFormatter.format(now);
}

/**
 * Returns ISO weekday in Asia/Karachi: 1 = Monday ... 7 = Sunday.
 */
export function weekdayIsoKarachi(now: Date = new Date()): number {
  const iso = todayKarachi(now);
  const d = parseIsoDateUtc(iso);
  const jsDay = d.getUTCDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay;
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

function formatYmdParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

/**
 * Adds (or subtracts) calendar days to a "YYYY-MM-DD" string.
 */
export function addDays(isoDate: string, days: number): string {
  const d = parseIsoDateUtc(isoDate);
  d.setUTCDate(d.getUTCDate() + Math.trunc(days));
  return formatYmdParts(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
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
 * Resolves a structured DateExpr (from Gemini) into a concrete Asia/Karachi ISO date.
 * Rules:
 * - offset_days: relative to today
 * - weekday: next occurrence STRICTLY after today (1=Mon..7=Sun)
 * - month_day: next occurrence on or after today (handles month ends & leap years)
 * - end_of_month: last day of the current month (if today is that day, today)
 * - absolute: validated YYYY-MM-DD calendar date
 * - none / unclear -> null
 * Range validation:
 * - direction === 'future' (promise): >= today and <= today + 180 (else flagged)
 * - direction === 'past' (occurred_on): <= today and >= today - 400 (else flagged)
 */
export function resolveDateExpr(
  expr: DateExpr | null | undefined,
  now: Date,
  options: { direction: "future" | "past" | "any" }
): ResolvedDate {
  if (!expr || expr.kind === "none") {
    return { iso: null, flagged: false };
  }

  if (expr.kind === "unclear") {
    return { iso: null, flagged: true, reason: "date_unclear" };
  }

  const today = todayKarachi(now);
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number);

  let resolved: string | null = null;

  switch (expr.kind) {
    case "offset_days": {
      if (
        typeof expr.offset_days !== "number" ||
        !Number.isInteger(expr.offset_days) ||
        expr.offset_days < -60 ||
        expr.offset_days > 400
      ) {
        return { iso: null, flagged: true, reason: "invalid_offset_days" };
      }
      resolved = addDays(today, expr.offset_days);
      break;
    }

    case "weekday": {
      const target = expr.weekday;
      if (
        typeof target !== "number" ||
        !Number.isInteger(target) ||
        target < 1 ||
        target > 7
      ) {
        return { iso: null, flagged: true, reason: "invalid_weekday" };
      }
      const current = weekdayIsoKarachi(now);
      let delta = (target - current + 7) % 7;
      if (delta === 0) delta = 7; // STRICTLY after today
      resolved = addDays(today, delta);
      break;
    }

    case "month_day": {
      const dom = expr.day_of_month;
      if (typeof dom !== "number" || !Number.isInteger(dom) || dom < 1 || dom > 31) {
        return { iso: null, flagged: true, reason: "invalid_day_of_month" };
      }

      if (typeof expr.month === "number") {
        if (!Number.isInteger(expr.month) || expr.month < 1 || expr.month > 12) {
          return { iso: null, flagged: true, reason: "invalid_month" };
        }
        let year = typeof expr.year === "number" ? expr.year : todayYear;
        let clampedDay = Math.min(dom, daysInMonth(year, expr.month));
        let candidate = formatYmdParts(year, expr.month, clampedDay);

        if (typeof expr.year !== "number" && diffDays(today, candidate) < 0) {
          year += 1;
          clampedDay = Math.min(dom, daysInMonth(year, expr.month));
          candidate = formatYmdParts(year, expr.month, clampedDay);
        }
        resolved = candidate;
      } else {
        // Next occurrence of day_of_month on or after today
        let year = todayYear;
        let month = todayMonth;
        let clampedDay = Math.min(dom, daysInMonth(year, month));
        if (clampedDay < todayDay) {
          month += 1;
          if (month > 12) {
            month = 1;
            year += 1;
          }
          clampedDay = Math.min(dom, daysInMonth(year, month));
        }
        resolved = formatYmdParts(year, month, clampedDay);
      }
      break;
    }

    case "end_of_month": {
      const lastDay = daysInMonth(todayYear, todayMonth);
      resolved = formatYmdParts(todayYear, todayMonth, lastDay);
      break;
    }

    case "absolute": {
      if (typeof expr.iso !== "string") {
        return { iso: null, flagged: true, reason: "missing_iso" };
      }
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expr.iso.trim());
      if (!match) {
        return { iso: null, flagged: true, reason: "invalid_iso_format" };
      }
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      if (!isValidCalendarDate(y, m, d)) {
        return { iso: null, flagged: true, reason: "invalid_calendar_date" };
      }
      resolved = formatYmdParts(y, m, d);
      break;
    }
  }

  if (!resolved) {
    return { iso: null, flagged: true, reason: "unresolved_date" };
  }

  const deltaFromToday = diffDays(today, resolved);

  if (options.direction === "future") {
    if (deltaFromToday < 0 || deltaFromToday > 180) {
      return {
        iso: resolved,
        flagged: true,
        reason:
          deltaFromToday < 0
            ? "promise_in_past"
            : "promise_beyond_180_days",
      };
    }
  } else if (options.direction === "past") {
    if (deltaFromToday > 0 || deltaFromToday < -400) {
      return {
        iso: resolved,
        flagged: true,
        reason:
          deltaFromToday > 0
            ? "occurred_on_in_future"
            : "occurred_on_too_old",
      };
    }
  }

  return { iso: resolved, flagged: false };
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
