import { describe, expect, it } from "vitest";
import { addDays, diffDays, todayKarachi } from "@/lib/dates";

describe("lib/dates", () => {
  it("computes today in Asia/Karachi (UTC+5) even across UTC midnight rollover", () => {
    // 2026-11-28T19:30:00Z is 2026-11-29 00:30 PKT
    const lateUtc = new Date("2026-11-28T19:30:00Z");
    expect(todayKarachi(lateUtc)).toBe("2026-11-29");

    // 2026-11-28T18:59:00Z is 2026-11-28 23:59 PKT
    const beforeMidnightPkt = new Date("2026-11-28T18:59:00Z");
    expect(todayKarachi(beforeMidnightPkt)).toBe("2026-11-28");
  });

  it("adds and diffs calendar days accurately", () => {
    expect(addDays("2026-11-28", 5)).toBe("2026-12-03");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffDays("2026-11-20", "2026-11-28")).toBe(8);
    expect(diffDays("2026-11-28", "2026-11-20")).toBe(-8);
  });
});
