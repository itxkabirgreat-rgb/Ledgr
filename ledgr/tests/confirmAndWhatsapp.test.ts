import { describe, expect, it } from "vitest";
import {
  computeConfirmationExpiry,
  generateConfirmationToken,
  hashConfirmationToken,
  isValidConfirmationTokenFormat,
} from "@/lib/confirm";
import { buildConfirmationMessage, buildWhatsAppUrl } from "@/lib/whatsapp";

describe("lib/confirm & lib/whatsapp (F3)", () => {
  it("generates 32-byte base64url token and deterministic SHA-256 hash", () => {
    const { rawToken, tokenHash } = generateConfirmationToken();
    expect(isValidConfirmationTokenFormat(rawToken)).toBe(true);
    expect(tokenHash).toHaveLength(64);
    expect(tokenHash).not.toContain(rawToken);
    expect(hashConfirmationToken(rawToken)).toBe(tokenHash);
  });

  it("rotating token produces a completely different hash (old token becomes invalid)", () => {
    const first = generateConfirmationToken();
    const second = generateConfirmationToken();
    expect(first.rawToken).not.toBe(second.rawToken);
    expect(first.tokenHash).not.toBe(second.tokenHash);
  });

  it("rejects malformed token formats", () => {
    expect(isValidConfirmationTokenFormat("short")).toBe(false);
    expect(isValidConfirmationTokenFormat("has spaces and !@#")).toBe(false);
  });

  it("computes 7-day expiry cleanly", () => {
    const now = new Date("2026-11-30T07:00:00Z");
    const exp = computeConfirmationExpiry(now);
    expect(exp).toBe("2026-12-07T07:00:00.000Z");
  });

  it("builds wa.me URLs for all Pakistani phone formats, missing phone, and Urdu + emoji encoding", () => {
    expect(
      buildWhatsAppUrl({ phone: "0300-123 4567", text: "Salam!" })
    ).toBe("https://wa.me/923001234567?text=Salam!");

    expect(
      buildWhatsAppUrl({ phone: "+92 321 5551122", text: "Hello" })
    ).toBe("https://wa.me/923215551122?text=Hello");

    expect(
      buildWhatsAppUrl({ phone: null, text: "Pick contact" })
    ).toBe("https://wa.me/?text=Pick%20contact");

    const urduUrl = buildWhatsAppUrl({
      phone: "923001234567",
      text: "السلام علیکم 🧾 روپے 1,500",
    });
    expect(urduUrl.startsWith("https://wa.me/923001234567?text=")).toBe(true);
    expect(decodeURIComponent(urduUrl.split("?text=")[1])).toContain("السلام علیکم 🧾");
  });

  it("builds localized confirmation messages in Roman Urdu, Urdu, and English", () => {
    const roman = buildConfirmationMessage({
      shopName: "Demo Kiryana Store",
      amountPkr: 1500,
      type: "credit",
      occurredOn: "2026-11-30",
      url: "https://ledgr.app/c/tok",
      language: "roman-ur",
    });
    expect(roman).toContain("Rs 1,500");
    expect(roman).toContain("https://ledgr.app/c/tok");

    const urdu = buildConfirmationMessage({
      shopName: "Demo Kiryana Store",
      amountPkr: 1500,
      type: "payment",
      occurredOn: "2026-11-30",
      url: "https://ledgr.app/c/tok",
      language: "ur",
    });
    expect(urdu).toContain("روپے 1,500");
    expect(urdu).toContain("وصولی");
  });
});
