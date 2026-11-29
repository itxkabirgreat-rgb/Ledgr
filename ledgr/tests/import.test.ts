import { describe, expect, it } from "vitest";
import {
  assembleImportDate,
  computeTotalsCheck,
  importParseModelOutputSchema,
  processImportedRows,
} from "@/lib/import";

describe("lib/import (F4 Bahi-Khata Photo Import)", () => {
  it("assembles dates from day/month/year + pageYear and flags invalid/missing dates", () => {
    expect(assembleImportDate(12, 11, null, 2026)).toEqual({
      iso: "2026-11-12",
      flagged: false,
    });
    expect(assembleImportDate(29, 2, 2026, 2026)).toEqual({
      iso: null,
      flagged: true,
    });
    expect(assembleImportDate(null, 11, 2026, 2026)).toEqual({
      iso: null,
      flagged: true,
    });
  });

  it("handles a messy bahi-khata page: strike-through, unclear cell, duplicate, fuzzy match, and totals mismatch", () => {
    const messyPage = {
      rows: [
        {
          day: 12,
          month: 11,
          year: null,
          customer_name: "Tariq Butt",
          description: "Atta 10kg",
          amount_pkr: 1850,
          type: "credit" as const,
          confidence: 0.94,
          issue: null,
        },
        {
          day: 14,
          month: 11,
          year: null,
          customer_name: "Bilaal",
          description: "Cheeni",
          amount_pkr: 1200,
          type: "credit" as const,
          confidence: 0.9,
          issue: null,
        },
        {
          day: 16,
          month: 11,
          year: null,
          customer_name: "Imran",
          description: "Biscuits",
          amount_pkr: 400,
          type: "credit" as const,
          confidence: 0.25,
          issue: "struck",
        },
        {
          day: 18,
          month: 11,
          year: null,
          customer_name: "New Shopper",
          description: "Oil",
          amount_pkr: null,
          type: "credit" as const,
          confidence: 0.35,
          issue: "amount illegible",
        },
      ],
      page_total_pkr: 3500,
    };

    expect(importParseModelOutputSchema.safeParse(messyPage).success).toBe(true);

    const processed = processImportedRows({
      modelOutput: messyPage,
      knownCustomers: [
        { id: "c-tariq", name: "Tariq Butt", aliases: [] },
        { id: "c-bilal", name: "Bilal Ahmed", aliases: ["Bilaal"] },
      ],
      existingEntries: [
        // Tariq 1850 on 2026-11-12 already exists -> duplicate!
        { customerId: "c-tariq", amountPkr: 1850, occurredOn: "2026-11-12" },
      ],
      pageYear: 2026,
    });

    // Row 0: exact match + duplicate -> deselected automatically
    expect(processed.rows[0].customerMatch.status).toBe("exact");
    expect(processed.rows[0].isDuplicate).toBe(true);
    expect(processed.rows[0].selected).toBe(false);

    // Row 1: matched Bilal Ahmed -> selected
    expect(processed.rows[1].customerMatch.matchedCustomerId).toBe("c-bilal");
    expect(processed.rows[1].selected).toBe(true);

    // Row 2: struck -> deselected
    expect(processed.rows[2].selected).toBe(false);

    // Row 3: illegible amount -> deselected
    expect(processed.rows[3].selected).toBe(false);

    // Totals check: selected sum 1200 != page_total 3500 -> mismatch
    expect(processed.totalsCheck.selectedSumPkr).toBe(1200);
    expect(processed.totalsCheck.matches).toBe(false);

    expect(
      computeTotalsCheck([{ selected: true, amountPkr: 3500 }], 3500).matches
    ).toBe(true);
  });
});
