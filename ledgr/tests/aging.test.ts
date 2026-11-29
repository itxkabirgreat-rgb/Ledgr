import { describe, expect, it } from "vitest";
import { computeAging } from "@/lib/aging";

describe("lib/aging", () => {
  // 2026-11-28 PKT
  const now = new Date("2026-11-28T07:00:00Z");

  it("matches payments FIFO to oldest credits and computes oldestUnpaidDays", () => {
    const summary = computeAging(
      [
        { id: "c1", type: "credit", amount_pkr: 1000, occurred_on: "2026-10-01", status: "confirmed" },
        { id: "c2", type: "credit", amount_pkr: 2000, occurred_on: "2026-11-10", status: "recorded" },
        { id: "p1", type: "payment", amount_pkr: 1000, occurred_on: "2026-11-05", status: "confirmed" },
      ],
      now
    );

    // c1 is fully cleared by p1; oldest unpaid is c2 (2026-11-10 -> 18 days)
    expect(summary.unpaidAmountPkr).toBe(2000);
    expect(summary.oldestUnpaidDate).toBe("2026-11-10");
    expect(summary.oldestUnpaidDays).toBe(18);
    expect(summary.bucket).toBe("8-30d");
  });

  it("returns paid when all credits are covered", () => {
    const summary = computeAging(
      [
        { id: "c1", type: "credit", amount_pkr: 1500, occurred_on: "2026-11-01", status: "confirmed" },
        { id: "p1", type: "payment", amount_pkr: 1500, occurred_on: "2026-11-15", status: "confirmed" },
      ],
      now
    );
    expect(summary.unpaidAmountPkr).toBe(0);
    expect(summary.oldestUnpaidDays).toBeNull();
    expect(summary.bucket).toBe("paid");
  });
});
