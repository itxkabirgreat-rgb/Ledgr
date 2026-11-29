import { describe, expect, it } from "vitest";
import { resolveDateExpr, weekdayIsoKarachi } from "@/lib/dates";

describe("lib/dates resolveDateExpr", () => {
  // Monday 2026-11-30 12:00 PKT (07:00 UTC)
  const monNov30 = new Date("2026-11-30T07:00:00Z");

  it("computes ISO weekday in Asia/Karachi (Monday = 1)", () => {
    expect(weekdayIsoKarachi(monNov30)).toBe(1);
  });

  it("resolves offset_days for future and past directions", () => {
    expect(
      resolveDateExpr(
        { kind: "offset_days", offset_days: 1 },
        monNov30,
        { direction: "future" }
      )
    ).toEqual({ iso: "2026-12-01", flagged: false });

    expect(
      resolveDateExpr(
        { kind: "offset_days", offset_days: -1 },
        monNov30,
        { direction: "past" }
      )
    ).toEqual({ iso: "2026-11-29", flagged: false });
  });

  it("resolves weekday STRICTLY after today (Monday on Monday -> +7 days)", () => {
    // Today is Monday 2026-11-30 -> weekday 1 must be next Monday 2026-12-07
    expect(
      resolveDateExpr(
        { kind: "weekday", weekday: 1 },
        monNov30,
        { direction: "future" }
      )
    ).toEqual({ iso: "2026-12-07", flagged: false });

    // Friday (5) from Monday Nov 30 -> Friday Dec 4
    expect(
      resolveDateExpr(
        { kind: "weekday", weekday: 5 },
        monNov30,
        { direction: "future" }
      )
    ).toEqual({ iso: "2026-12-04", flagged: false });
  });

  it("resolves month_day on or after today and clamps month ends", () => {
    // 1st of month from Nov 30 -> Dec 1
    expect(
      resolveDateExpr(
        { kind: "month_day", day_of_month: 1 },
        monNov30,
        { direction: "future" }
      )
    ).toEqual({ iso: "2026-12-01", flagged: false });

    // 30th on Nov 30 -> today (on or after)
    expect(
      resolveDateExpr(
        { kind: "month_day", day_of_month: 30 },
        monNov30,
        { direction: "future" }
      )
    ).toEqual({ iso: "2026-11-30", flagged: false });

    // 31st in a non-leap Feb clamps to Feb 28
    const feb10 = new Date("2026-02-10T07:00:00Z");
    expect(
      resolveDateExpr(
        { kind: "month_day", day_of_month: 31 },
        feb10,
        { direction: "future" }
      )
    ).toEqual({ iso: "2026-02-28", flagged: false });
  });

  it("resolves end_of_month including when today is already month end and leap years", () => {
    expect(
      resolveDateExpr({ kind: "end_of_month" }, monNov30, { direction: "future" })
    ).toEqual({ iso: "2026-11-30", flagged: false });

    const leapFeb = new Date("2028-02-10T07:00:00Z");
    expect(
      resolveDateExpr({ kind: "end_of_month" }, leapFeb, { direction: "future" })
    ).toEqual({ iso: "2028-02-29", flagged: false });
  });

  it("validates leap days on absolute dates", () => {
    const feb2028 = new Date("2028-02-10T07:00:00Z");
    expect(
      resolveDateExpr(
        { kind: "absolute", iso: "2028-02-29" },
        feb2028,
        { direction: "future" }
      )
    ).toEqual({ iso: "2028-02-29", flagged: false });

    const invalidLeap = resolveDateExpr(
      { kind: "absolute", iso: "2026-02-29" },
      monNov30,
      { direction: "any" }
    );
    expect(invalidLeap.iso).toBeNull();
    expect(invalidLeap.flagged).toBe(true);
  });

  it("flags promises beyond 180 days or in the past, and occurred_on in the future or >400d old", () => {
    const tooFar = resolveDateExpr(
      { kind: "offset_days", offset_days: 181 },
      monNov30,
      { direction: "future" }
    );
    expect(tooFar.flagged).toBe(true);
    expect(tooFar.reason).toBe("promise_beyond_180_days");

    const promisePast = resolveDateExpr(
      { kind: "offset_days", offset_days: -1 },
      monNov30,
      { direction: "future" }
    );
    expect(promisePast.flagged).toBe(true);
    expect(promisePast.reason).toBe("promise_in_past");

    const occurredFuture = resolveDateExpr(
      { kind: "offset_days", offset_days: 1 },
      monNov30,
      { direction: "past" }
    );
    expect(occurredFuture.flagged).toBe(true);
    expect(occurredFuture.reason).toBe("occurred_on_in_future");

    const occurredOld = resolveDateExpr(
      { kind: "absolute", iso: "2025-01-01" },
      monNov30,
      { direction: "past" }
    );
    expect(occurredOld.flagged).toBe(true);
    expect(occurredOld.reason).toBe("occurred_on_too_old");
  });

  it("returns null for none (unflagged) and unclear (flagged)", () => {
    expect(
      resolveDateExpr({ kind: "none" }, monNov30, { direction: "future" })
    ).toEqual({ iso: null, flagged: false });

    const unclear = resolveDateExpr({ kind: "unclear" }, monNov30, {
      direction: "future",
    });
    expect(unclear.iso).toBeNull();
    expect(unclear.flagged).toBe(true);
  });
});
