import { describe, expect, it } from "vitest";
import {
  formatPhoneDisplay,
  isValidPakistanPhone,
  normalizePakistanPhone,
} from "@/lib/phone";

describe("lib/phone", () => {
  it("normalizes 03XX, +92, 92, 0092 with spaces/dashes to 92XXXXXXXXXX", () => {
    expect(normalizePakistanPhone("0300 1234567")).toBe("923001234567");
    expect(normalizePakistanPhone("0300-123-4567")).toBe("923001234567");
    expect(normalizePakistanPhone("+92 300 1234567")).toBe("923001234567");
    expect(normalizePakistanPhone("923001234567")).toBe("923001234567");
    expect(normalizePakistanPhone("00923001234567")).toBe("923001234567");
    // Urdu digits
    expect(normalizePakistanPhone("۰۳۰۰۱۲۳۴۵۶۷")).toBe("923001234567");
  });

  it("rejects invalid phone numbers", () => {
    expect(normalizePakistanPhone("12345")).toBeNull();
    expect(normalizePakistanPhone("04235761234")).toBeNull(); // landline
    expect(isValidPakistanPhone("abc")).toBe(false);
  });

  it("formats canonical numbers cleanly", () => {
    expect(formatPhoneDisplay("923001234567")).toBe("+92 300 1234567");
  });
});
