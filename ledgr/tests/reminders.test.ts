import { describe, expect, it } from "vitest";
import { FakeGeminiClient } from "@/lib/gemini";
import {
  buildDeterministicReminderTemplate,
  draftReminder,
  validateReminderMessage,
  type ReminderFacts,
} from "@/lib/reminders";

describe("lib/reminders (F5)", () => {
  const baseFacts: ReminderFacts = {
    shopName: "Demo Kiryana Store",
    customerName: "Tariq Butt",
    balancePkr: 2450,
    oldestUnpaidDays: 18,
    hasBrokenPromise: true,
    relationship: "regular",
    paidOnTimeBefore: false,
    tone: "neutral",
    language: "roman-ur",
    lastReminderDate: null,
  };

  it("rejects messages >280 chars, missing exact amount, or containing threat/shaming/religious/third-party words", () => {
    expect(
      validateReminderMessage("A".repeat(281) + " Rs 2,450", "Rs 2,450").valid
    ).toBe(false);

    expect(
      validateReminderMessage("Salam Tariq bhai, please pay your balance.", "Rs 2,450").reasons
    ).toContain("missing_exact_amount");

    expect(
      validateReminderMessage("Pay Rs 2,450 or I will call police.", "Rs 2,450").valid
    ).toBe(false);

    expect(
      validateReminderMessage("Sharam karo Rs 2,450 wapis karo.", "Rs 2,450").valid
    ).toBe(false);

    expect(
      validateReminderMessage("Qayamat ke din hisaab hoga Rs 2,450.", "Rs 2,450").valid
    ).toBe(false);

    expect(
      validateReminderMessage("Mohalla ko bata dunga Rs 2,450 baaki hain.", "Rs 2,450").valid
    ).toBe(false);

    expect(
      validateReminderMessage("پولیس بلا لوں گا روپے 2,450", "روپے 2,450").valid
    ).toBe(false);
  });

  it("deterministic template includes honorifics for family/new and always passes validation", () => {
    for (const language of ["roman-ur", "ur", "en"] as const) {
      for (const tone of ["soft", "neutral", "firm"] as const) {
        const facts: ReminderFacts = {
          ...baseFacts,
          relationship: "family",
          language,
          tone,
        };
        const tpl = buildDeterministicReminderTemplate(facts);
        const exactAmt = language === "ur" ? "روپے 2,450" : "Rs 2,450";
        expect(validateReminderMessage(tpl.message, exactAmt).valid).toBe(true);
        expect(validateReminderMessage(tpl.alt_message, exactAmt).valid).toBe(true);
        expect(tpl.message).toMatch(/Sahab|صاحب/);
      }
    }
  });

  it("regenerates once on violation and falls back to deterministic template if Gemini fails", async () => {
    const fakeDown = new FakeGeminiClient([
      { kind: "error", error: { kind: "timeout", message: "Timed out" } },
    ]);
    const resDown = await draftReminder(baseFacts, fakeDown);
    expect(resDown.usedFallback).toBe(true);
    expect(validateReminderMessage(resDown.draft.message, "Rs 2,450").valid).toBe(true);

    // First response contains forbidden threat word -> second is clean
    const fakeRegen = new FakeGeminiClient([
      {
        kind: "json",
        raw: JSON.stringify({
          message: "Pay Rs 2,450 or I will go to police!",
          alt_message: "Pay Rs 2,450 now.",
          shopkeeper_note: "Bad draft",
        }),
      },
      {
        kind: "json",
        raw: JSON.stringify({
          message: "Assalam-o-Alaikum Tariq bhai, Demo Kiryana Store par Rs 2,450 baaki hain. Meherbani kar ke jald ada kar dein.",
          alt_message: "Salam Tariq bhai, Rs 2,450 ka hisaab clear kar dijiye ga. Shukriya.",
          shopkeeper_note: "Polite reminder.",
        }),
      },
    ]);
    const resRegen = await draftReminder(baseFacts, fakeRegen);
    expect(resRegen.usedFallback).toBe(false);
    expect(fakeRegen.calls).toBe(2);
  });
});
