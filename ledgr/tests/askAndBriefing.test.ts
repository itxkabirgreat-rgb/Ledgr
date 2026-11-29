import { describe, expect, it } from "vitest";
import {
  buildDeterministicAskFallback,
  verifyAskAnswerNumbers,
} from "@/lib/ask";
import {
  buildDeterministicBriefing,
  verifyBriefingNumbers,
  type BriefingFacts,
} from "@/lib/briefing";

describe("lib/ask & lib/briefing (F7)", () => {
  it("verifyAskAnswerNumbers accepts grounded numbers and rejects invented numbers", () => {
    const toolResults = [
      { status: "ok", customer: "Ali Hassan", balance_pkr: 1500, disputed_count: 1 },
    ];

    expect(
      verifyAskAnswerNumbers("Ali Hassan owes Rs 1,500 (1 disputed entry).", toolResults)
    ).toBe(true);

    // Invented Rs 9,999 must be rejected!
    expect(
      verifyAskAnswerNumbers("Ali Hassan owes Rs 9,999.", toolResults)
    ).toBe(false);
  });

  it("buildDeterministicAskFallback handles ambiguous, no-data, and balance results cleanly", () => {
    expect(
      buildDeterministicAskFallback(
        [{ name: "get_customer_balance", result: { status: "ambiguous", candidates: ["Ali Hassan", "Ali Raza"] } }],
        "en"
      )
    ).toContain("Ali Hassan, Ali Raza");

    expect(
      buildDeterministicAskFallback(
        [{ name: "get_customer_balance", result: { status: "none" } }],
        "en"
      )
    ).toContain("No customer");

    expect(
      buildDeterministicAskFallback(
        [{ name: "get_customer_balance", result: { status: "ok", customer: "Bilal Ahmed", balance_pkr: 1200 } }],
        "en"
      )
    ).toBe("Bilal Ahmed: Rs 1,200");
  });

  it("briefing deterministic template and number post-check work in EN and UR", () => {
    const facts: BriefingFacts = {
      day: "2026-11-30",
      todayCreditPkr: 2400,
      todayPaymentPkr: 1500,
      overduePromiseCount: 3,
      overduePromiseAmountPkr: 5200,
      pendingConfirmationsCount: 2,
      disputedEntriesCount: 1,
      topFollowUps: [{ name: "Imran Sheikh", overduePkr: 3000 }],
    };

    const enText = buildDeterministicBriefing(facts, "en");
    const urText = buildDeterministicBriefing(facts, "ur");

    expect(verifyBriefingNumbers(enText, facts)).toBe(true);
    expect(verifyBriefingNumbers(urText, facts)).toBe(true);
    expect(verifyBriefingNumbers("Today you collected Rs 99,000!", facts)).toBe(false);
  });
});
