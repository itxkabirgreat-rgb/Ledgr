import { describe, expect, it } from "vitest";
import {
  computeCustomerScore,
  verifySentenceNumbersAgainstFacts,
  type ScoringEntry,
} from "@/lib/scoring";
import type { PromiseRecord } from "@/lib/promises";

describe("lib/scoring Counter Advisor (14+ scenarios)", () => {
  const now = new Date("2026-11-30T07:00:00Z"); // 2026-11-30 PKT

  const mkEntry = (
    id: string,
    type: "credit" | "payment",
    amount: number,
    occurredOn: string,
    status: ScoringEntry["status"] = "confirmed"
  ): ScoringEntry => ({
    id,
    type,
    amount_pkr: amount,
    occurred_on: occurredOn,
    status,
  });

  const mkPromise = (
    id: string,
    entryId: string,
    promisedDate: string,
    amount: number,
    status: PromiseRecord["status"],
    resolvedAt: string | null = null
  ): PromiseRecord => ({
    id,
    entry_id: entryId,
    promised_date: promisedDate,
    promised_amount_pkr: amount,
    status,
    resolved_by_entry_id: resolvedAt ? "pay" : null,
    resolved_at: resolvedAt,
  });

  it("1. new customer (<3 lifetime credits) gets band='new' and trial limit", () => {
    const res = computeCustomerScore({
      entries: [mkEntry("c1", "credit", 800, "2026-11-28")],
      promises: [],
      defaultTrialLimitPkr: 2000,
      requestedAmountPkr: 1000,
      now,
    });
    expect(res.band).toBe("new");
    expect(res.limit_total).toBe(2000);
    expect(res.remaining_credit).toBe(1200);
    expect(res.warn).toBe(false);
  });

  it("2. new customer requesting above remaining trial limit triggers warn=true", () => {
    const res = computeCustomerScore({
      entries: [mkEntry("c1", "credit", 1500, "2026-11-28")],
      promises: [],
      defaultTrialLimitPkr: 2000,
      requestedAmountPkr: 700,
      now,
    });
    expect(res.band).toBe("new");
    expect(res.remaining_credit).toBe(500);
    expect(res.warn).toBe(true);
  });

  it("3. reliable payer gets green band with 1.5x typical monthly credit", () => {
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 2000, "2026-09-05"),
        mkEntry("p1", "payment", 2000, "2026-09-12"),
        mkEntry("c2", "credit", 2000, "2026-10-05"),
        mkEntry("p2", "payment", 2000, "2026-10-12"),
        mkEntry("c3", "credit", 2000, "2026-11-05"),
        mkEntry("p3", "payment", 2000, "2026-11-12"),
      ],
      promises: [
        mkPromise("pr1", "c1", "2026-09-15", 2000, "kept", "2026-09-12"),
        mkPromise("pr2", "c2", "2026-10-15", 2000, "kept", "2026-10-12"),
        mkPromise("pr3", "c3", "2026-11-15", 2000, "kept", "2026-11-12"),
      ],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.score).toBe(100);
    expect(res.band).toBe("green");
    expect(res.limit_total).toBe(3000); // 1.5 * 2000
    expect(res.remaining_credit).toBe(3000);
  });

  it("4. chronic delayer with broken promises and old unpaid debt gets red band (limit 0)", () => {
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 3000, "2026-09-01"),
        mkEntry("c2", "credit", 2000, "2026-10-01"),
        mkEntry("c3", "credit", 2000, "2026-11-01"),
      ],
      promises: [
        mkPromise("pr1", "c1", "2026-09-10", 3000, "open"),
        mkPromise("pr2", "c2", "2026-10-10", 2000, "open"),
        mkPromise("pr3", "c3", "2026-11-10", 2000, "open"),
      ],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.band).toBe("red");
    expect(res.score).toBeLessThan(50);
    expect(res.limit_total).toBe(0);
    expect(res.remaining_credit).toBe(0);
  });

  it("5. disputed history applies 5 points per dispute capped at 15", () => {
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 1000, "2026-11-01", "disputed"),
        mkEntry("p1", "payment", 1000, "2026-11-05"),
        mkEntry("c2", "credit", 1000, "2026-11-10", "disputed"),
        mkEntry("p2", "payment", 1000, "2026-11-12"),
        mkEntry("c3", "credit", 1000, "2026-11-20", "disputed"),
        mkEntry("p3", "payment", 1000, "2026-11-22"),
        mkEntry("c4", "credit", 1000, "2026-11-25", "disputed"),
        mkEntry("p4", "payment", 1000, "2026-11-26"),
      ],
      promises: [],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.disputes_90d).toBe(4);
    expect(res.score).toBe(85); // 100 - 15 cap
  });

  it("6. large balance relative to typical monthly credit applies balance penalty capped at 25", () => {
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 1000, "2026-09-25"),
        mkEntry("c2", "credit", 1000, "2026-10-25"),
        mkEntry("c3", "credit", 1000, "2026-11-25"),
        mkEntry("c4", "credit", 1000, "2026-11-28"),
      ],
      promises: [],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.factors.some((f) => f.key === "balance")).toBe(true);
  });

  it("7. fewer than 3 due promises incurs 0 promise penalty", () => {
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 1000, "2026-11-01"),
        mkEntry("p1", "payment", 1000, "2026-11-05"),
        mkEntry("c2", "credit", 1000, "2026-11-10"),
        mkEntry("p2", "payment", 1000, "2026-11-12"),
        mkEntry("c3", "credit", 1000, "2026-11-20"),
        mkEntry("p3", "payment", 1000, "2026-11-22"),
      ],
      promises: [
        mkPromise("pr1", "c1", "2026-11-03", 1000, "open"),
        mkPromise("pr2", "c2", "2026-11-11", 1000, "open"),
      ],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.due_promises_90d).toBe(2);
    expect(res.score).toBe(100);
  });

  it("8. no credit in the last 6 months (zero typical credit) avoids division by zero", () => {
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 1000, "2025-10-01"),
        mkEntry("p1", "payment", 1000, "2025-10-05"),
        mkEntry("c2", "credit", 1000, "2025-11-01"),
        mkEntry("p2", "payment", 1000, "2025-11-05"),
        mkEntry("c3", "credit", 1000, "2025-12-01"),
        mkEntry("p3", "payment", 1000, "2025-12-05"),
      ],
      promises: [],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.typical_monthly_credit).toBe(0);
    expect(Number.isNaN(res.score)).toBe(false);
    expect(res.score).toBe(100);
    expect(res.limit_total).toBe(0);
  });

  it("9. payment-only customer stays band='new' with zero errors", () => {
    const res = computeCustomerScore({
      entries: [mkEntry("p1", "payment", 500, "2026-11-20")],
      promises: [],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.band).toBe("new");
    expect(res.balance_pkr).toBe(-500);
    expect(res.remaining_credit).toBe(2500);
  });

  it("10. exact boundary score = 75 is green", () => {
    // 50 days unpaid -> aging penalty = 25 -> score = 75
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 1000, "2026-09-01"),
        mkEntry("p1", "payment", 1000, "2026-09-05"),
        mkEntry("c2", "credit", 1000, "2026-10-01"),
        mkEntry("p2", "payment", 1000, "2026-10-05"),
        mkEntry("c3", "credit", 1000, "2026-10-11"), // 50 days before Nov 30
      ],
      promises: [],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.oldest_unpaid_days).toBe(50);
    expect(res.score).toBe(75);
    expect(res.band).toBe("green");
  });

  it("11. exact boundary score = 50 is amber (0.75x typical)", () => {
    // aging = 30 (60d unpaid) + 4 disputes capped at 15 + 10% balance? Let's craft exact 50:
    // 60 days unpaid -> aging = 30; 3 disputes -> 15; 24 days avg pay -> slow_pay = 5 -> total 50
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 1000, "2026-09-01", "disputed"),
        mkEntry("p1", "payment", 1000, "2026-09-25"), // 24 days -> slow_pay = (24-14)/2 = 5
        mkEntry("c2", "credit", 1000, "2026-09-05", "disputed"),
        mkEntry("p2", "payment", 1000, "2026-09-29"), // 24 days
        mkEntry("c3", "credit", 1000, "2026-10-01", "disputed"), // 60 days unpaid -> aging = 30
      ],
      promises: [],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.score).toBe(50);
    expect(res.band).toBe("amber");
  });

  it("12. score = 49 is red with limit_total = 0", () => {
    // Same as #11 but 26 days avg pay -> slow_pay = 6 -> score = 49
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 1000, "2026-09-01", "disputed"),
        mkEntry("p1", "payment", 1000, "2026-09-27"), // 26 days -> slow_pay = 6
        mkEntry("c2", "credit", 1000, "2026-09-05", "disputed"),
        mkEntry("p2", "payment", 1000, "2026-10-01"), // 26 days
        mkEntry("c3", "credit", 1000, "2026-10-01", "disputed"), // 60 days unpaid -> aging = 30
      ],
      promises: [],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.score).toBe(49);
    expect(res.band).toBe("red");
    expect(res.limit_total).toBe(0);
  });

  it("13. void entries are completely excluded from lifetime credit count and score", () => {
    const res = computeCustomerScore({
      entries: [
        mkEntry("c1", "credit", 5000, "2026-09-01", "void"),
        mkEntry("c2", "credit", 5000, "2026-10-01", "void"),
        mkEntry("c3", "credit", 500, "2026-11-28", "recorded"),
      ],
      promises: [],
      defaultTrialLimitPkr: 2000,
      now,
    });
    expect(res.lifetime_credit_count).toBe(1);
    expect(res.band).toBe("new");
    expect(res.balance_pkr).toBe(500);
  });

  it("14. Gemini advisor sentence number post-check catches invented numbers", () => {
    expect(
      verifySentenceNumbersAgainstFacts(
        "Good history (score 88): Rs 2,500 remaining.",
        [88, 2500]
      )
    ).toBe(true);

    expect(
      verifySentenceNumbersAgainstFacts(
        "Good history (score 88): Rs 9,999 remaining.",
        [88, 2500]
      )
    ).toBe(false);
  });
});
