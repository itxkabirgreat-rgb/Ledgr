import { describe, expect, it } from "vitest";
import { parseResultSchema } from "@/lib/voice/schemas";
import {
  checkAmountConsistency,
  processVoiceParse,
  type KnownCustomerForVoice,
} from "@/lib/voice/process";

describe("lib/voice/schemas & lib/voice/process", () => {
  const now = new Date("2026-11-30T07:00:00Z"); // Monday 2026-11-30 PKT

  const customers: KnownCustomerForVoice[] = [
    { id: "c1", name: "Ali Hassan", aliases: ["Ali", "Aly", "علی"] },
    { id: "c2", name: "Bilal Ahmed", aliases: ["Bilaal"] },
    { id: "c3", name: "Muhammad Usman", aliases: ["Mohammad Usman", "Usman"] },
  ];

  const validParse = {
    language_detected: "roman-ur" as const,
    transcript: "Ali ko do kilo cheeni aur dahi, pandrah sau likh do, kal tak de dega",
    intent: "add_credit" as const,
    customer_name: "Aly",
    items: [
      { name: "cheeni", qty: 2, unit: "kg" },
      { name: "dahi", qty: null, unit: null },
    ],
    amount_pkr: 1500,
    occurred_on: { kind: "none" as const },
    promise: {
      expr: { kind: "offset_days" as const, offset_days: 1 },
      phrase: "kal tak de dega",
    },
    note: null,
    confidence: { customer: 0.92, amount: 0.95, date: 0.9, intent: 0.96 },
    needs_review_fields: [],
    clarifying_question: null,
  };

  it("validates valid ParseResult and rejects extra fields or invalid ranges", () => {
    expect(parseResultSchema.safeParse(validParse).success).toBe(true);
    expect(
      parseResultSchema.safeParse({ ...validParse, extra_field: true }).success
    ).toBe(false);
    expect(
      parseResultSchema.safeParse({ ...validParse, amount_pkr: -50 }).success
    ).toBe(false);
  });

  it("flags amount when numeric tokens exist and amount matches none with no number words", () => {
    const mismatch = checkAmountConsistency("Ali ko 500 likh do", 1500);
    expect(mismatch.flagged).toBe(true);

    const exactNum = checkAmountConsistency("Ali ko 500 likh do", 500);
    expect(exactNum.flagged).toBe(false);

    const numberWord = checkAmountConsistency("Ali ko pandrah sau likh do", 1500);
    expect(numberWord.flagged).toBe(false);
  });

  it("matches exact customer across spelling variants and resolves tomorrow promise", () => {
    const out = processVoiceParse(validParse, customers, now);
    expect(out.customerMatch.status).toBe("exact");
    expect(out.customerMatch.matchedCustomer?.id).toBe("c1");
    expect(out.resolvedOccurredOn.iso).toBe("2026-11-30");
    expect(out.resolvedPromiseDate?.iso).toBe("2026-12-01");
    expect(out.canSave).toBe(true);
  });

  it("marks ambiguous when two customers named Ali exist and blocks canSave", () => {
    const twoAlis: KnownCustomerForVoice[] = [
      ...customers,
      { id: "c4", name: "Ali Raza", aliases: ["Ali"] },
    ];
    const out = processVoiceParse(
      { ...validParse, customer_name: "Ali" },
      twoAlis,
      now
    );
    expect(out.customerMatch.status).toBe("ambiguous");
    expect(out.customerMatch.candidates.length).toBeGreaterThanOrEqual(2);
    expect(out.canSave).toBe(false);
  });

  it("blocks canSave and flags amount when amount_pkr is null", () => {
    const out = processVoiceParse(
      {
        ...validParse,
        amount_pkr: null,
        clarifying_question: "Kitni raqam likhni hai?",
      },
      customers,
      now
    );
    expect(out.canSave).toBe(false);
    expect(out.flaggedFields).toContain("amount");
  });
});
