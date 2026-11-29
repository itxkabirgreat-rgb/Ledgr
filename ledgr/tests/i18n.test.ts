import { describe, expect, it } from "vitest";
import { getDirection, isValidUiLanguage, t } from "@/lib/i18n";

describe("lib/i18n", () => {
  it("maps en -> ltr and ur -> rtl", () => {
    expect(getDirection("en")).toBe("ltr");
    expect(getDirection("ur")).toBe("rtl");
    expect(isValidUiLanguage("en")).toBe(true);
    expect(isValidUiLanguage("ur")).toBe(true);
    expect(isValidUiLanguage("fr")).toBe(false);
  });

  it("returns localized strings for English and Urdu", () => {
    expect(t("en", "tagline")).toBe("Speak. Ledgr records.");
    expect(t("ur", "tagline")).toBe("بولو۔ لیجر لکھ دے گا۔");
  });
});
