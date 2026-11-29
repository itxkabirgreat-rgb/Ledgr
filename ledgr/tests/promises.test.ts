import { describe, expect, it } from "vitest";
import { allocatePaymentsFIFO, derivePromiseState } from "@/lib/promises";

describe("lib/promises", () => {
  // 2026-11-28 12:00 PKT
  const now = new Date("2026-11-28T07:00:00Z");

  it("derives kept_on_time, kept_late, open, partial, broken, and void states", () => {
    expect(
      derivePromiseState(
        { status: "kept", promised_date: "2026-11-20", resolved_at: "2026-11-19T10:00:00+05:00" },
        now
      )
    ).toBe("kept_on_time");

    expect(
      derivePromiseState(
        { status: "kept", promised_date: "2026-11-20", resolved_at: "2026-11-22T10:00:00+05:00" },
        now
      )
    ).toBe("kept_late");

    expect(
      derivePromiseState(
        { status: "open", promised_date: "2026-11-28", resolved_at: null },
        now
      )
    ).toBe("open");

    expect(
      derivePromiseState(
        { status: "open", promised_date: "2026-11-27", resolved_at: null },
        now
      )
    ).toBe("broken");

    expect(
      derivePromiseState(
        { status: "partial", promised_date: "2026-11-27", resolved_at: null },
        now
      )
    ).toBe("broken");

    expect(
      derivePromiseState(
        { status: "partial", promised_date: "2026-12-05", resolved_at: null },
        now
      )
    ).toBe("partial");

    expect(
      derivePromiseState(
        { status: "void", promised_date: "2026-11-01", resolved_at: null },
        now
      )
    ).toBe("void");
  });

  it("allocates payments FIFO and cascades across multiple promises", () => {
    const promises = [
      {
        id: "p1",
        entry_id: "e1",
        promised_date: "2026-11-10",
        promised_amount_pkr: 1000,
        status: "open" as const,
        resolved_by_entry_id: null,
        resolved_at: null,
      },
      {
        id: "p2",
        entry_id: "e2",
        promised_date: "2026-11-20",
        promised_amount_pkr: 2000,
        status: "open" as const,
        resolved_by_entry_id: null,
        resolved_at: null,
      },
      {
        id: "p3",
        entry_id: "e3",
        promised_date: "2026-12-05",
        promised_amount_pkr: 1500,
        status: "open" as const,
        resolved_by_entry_id: null,
        resolved_at: null,
      },
    ];

    const payments = [
      // One large payment of 2500 on Nov 18 clears p1 (late) and partially pays p2 (1500/2000)
      { id: "pay1", amount_pkr: 2500, occurred_on: "2026-11-18", status: "recorded" as const },
      // Voided payment should be ignored
      { id: "pay_void", amount_pkr: 5000, occurred_on: "2026-11-19", status: "void" as const },
    ];

    const result = allocatePaymentsFIFO(promises, payments, now);
    const byId = Object.fromEntries(result.map((r) => [r.id, r]));

    expect(byId.p1.status).toBe("kept");
    expect(byId.p1.display_state).toBe("kept_late");
    expect(byId.p1.resolved_by_entry_id).toBe("pay1");

    expect(byId.p2.status).toBe("partial");
    expect(byId.p2.allocated_pkr).toBe(1500);
    expect(byId.p2.remaining_pkr).toBe(500);
    // Nov 20 < Nov 28 => broken
    expect(byId.p2.display_state).toBe("broken");

    expect(byId.p3.status).toBe("open");
    expect(byId.p3.remaining_pkr).toBe(1500);
    expect(byId.p3.display_state).toBe("open");
  });
});
