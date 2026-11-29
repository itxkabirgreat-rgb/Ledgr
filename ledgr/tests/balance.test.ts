import { describe, expect, it } from "vitest";
import { computeBalance, computeBalanceSummary, formatPKR } from "@/lib/balance";

describe("lib/balance", () => {
  it("computes SUM(credit) - SUM(payment) excluding void entries", () => {
    const bal = computeBalance([
      { type: "credit", amount_pkr: 2500, status: "recorded" },
      { type: "credit", amount_pkr: 1000, status: "confirmed" },
      { type: "payment", amount_pkr: 1200, status: "recorded" },
      { type: "credit", amount_pkr: 9999, status: "void" },
      { type: "payment", amount_pkr: 500, status: "void" },
    ]);
    expect(bal).toBe(2300);
  });

  it("includes disputed entries in balance and flags them", () => {
    const summary = computeBalanceSummary([
      { type: "credit", amount_pkr: 2000, status: "confirmed" },
      { type: "credit", amount_pkr: 1750, status: "disputed" },
      { type: "payment", amount_pkr: 1000, status: "recorded" },
    ]);
    expect(summary.balancePkr).toBe(2750);
    expect(summary.hasDisputed).toBe(true);
    expect(summary.disputedCount).toBe(1);
    expect(summary.disputedAmountPkr).toBe(1750);
  });

  it("formats integer PKR with Intl en-PK and no decimals", () => {
    expect(formatPKR(0)).toBe("Rs 0");
    expect(formatPKR(12500)).toBe("Rs 12,500");
    expect(formatPKR(-450)).toBe("-Rs 450");
    expect(formatPKR(1500, { showSign: true })).toBe("+Rs 1,500");
  });
});
