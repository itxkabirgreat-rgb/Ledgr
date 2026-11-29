import { describe, expect, it } from "vitest";
import { matchCustomers, nameSimilarity, normalizeName } from "@/lib/names";

describe("lib/names", () => {
  it("normalizes common Roman-Urdu spelling variants to the same form", () => {
    expect(normalizeName("Ali")).toBe(normalizeName("Aly"));
    expect(normalizeName("Ali")).toBe(normalizeName("Alii"));

    expect(normalizeName("Muhammad")).toBe(normalizeName("Mohammad"));
    expect(normalizeName("Muhammad")).toBe(normalizeName("Muhammed"));
    expect(normalizeName("Muhammad")).toBe(normalizeName("Mohd"));

    expect(normalizeName("Bilal")).toBe(normalizeName("Bilaal"));
  });

  it("matches customers across Roman-Urdu spellings, Urdu script, and aliases", () => {
    const customers = [
      { id: "1", name: "Bilal Ahmed", aliases: ["بلال احمد"], phone: "923339876543" },
      { id: "2", name: "ساجد علی", aliases: ["Sajid Ali"], phone: "923126664433" },
      { id: "3", name: "Muhammad Usman", aliases: ["Usman"], phone: "923001112233" },
    ];

    expect(matchCustomers("Bilaal", customers)[0]?.customer.id).toBe("1");
    expect(matchCustomers("Sajid Aly", customers)[0]?.customer.id).toBe("2");
    expect(matchCustomers("Mohammad Usmaan", customers)[0]?.customer.id).toBe("3");
    expect(matchCustomers("9876543", customers)[0]?.customer.id).toBe("1");
  });

  it("scores exact matches as 1.0", () => {
    expect(nameSimilarity("Alii", "Ali")).toBe(1);
  });
});
