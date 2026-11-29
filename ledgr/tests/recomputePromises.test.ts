import { describe, expect, it } from "vitest";
import {
  recomputePromises,
  type EntryForRecompute,
  type PromiseRecord,
} from "@/lib/promises";

describe("lib/promises recomputePromises (15+ scenarios)", () => {
  // Monday 2026-11-30 PKT
  const now = new Date("2026-11-30T07:00:00Z");

  const mkPromise = (
    id: string,
    entryId: string,
    promisedDate: string,
    amount: number,
    status: PromiseRecord["status"] = "open"
  ): PromiseRecord => ({
    id,
    entry_id: entryId,
    promised_date: promisedDate,
    promised_amount_pkr: amount,
    status,
    resolved_by_entry_id: null,
    resolved_at: null,
  });

  const mkEntry = (
    id: string,
    type: "credit" | "payment",
    amount: number,
    occurredOn: string,
    status: EntryForRecompute["status"] = "recorded"
  ): EntryForRecompute => ({
    id,
    type,
    amount_pkr: amount,
    occurred_on: occurredOn,
    status,
  });

  it("1. single payment equal to promise marks kept_on_time", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-11-25", 1000)],
      [
        mkEntry("c1", "credit", 1000, "2026-11-15"),
        mkEntry("pay1", "payment", 1000, "2026-11-24"),
      ],
      now
    );
    expect(res[0]).toMatchObject({
      paid_pkr: 1000,
      remaining_pkr: 0,
      status: "kept",
      display_state: "kept_on_time",
      resolved_by_entry_id: "pay1",
      resolved_at: "2026-11-24",
    });
  });

  it("2. single payment on exact promised date marks kept_on_time", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-11-25", 1000)],
      [
        mkEntry("c1", "credit", 1000, "2026-11-15"),
        mkEntry("pay1", "payment", 1000, "2026-11-25"),
      ],
      now
    );
    expect(res[0].display_state).toBe("kept_on_time");
  });

  it("3. single payment after promised date marks kept_late", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-11-20", 1000)],
      [
        mkEntry("c1", "credit", 1000, "2026-11-10"),
        mkEntry("pay1", "payment", 1000, "2026-11-26"),
      ],
      now
    );
    expect(res[0].status).toBe("kept");
    expect(res[0].display_state).toBe("kept_late");
  });

  it("4. short payment on future promise marks partial", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-12-05", 1000)],
      [
        mkEntry("c1", "credit", 1000, "2026-11-20"),
        mkEntry("pay1", "payment", 400, "2026-11-28"),
      ],
      now
    );
    expect(res[0]).toMatchObject({
      paid_pkr: 400,
      remaining_pkr: 600,
      status: "partial",
      display_state: "partial",
      resolved_by_entry_id: null,
    });
  });

  it("5. short payment on overdue promise marks stored=partial, display=broken", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-11-25", 1000)],
      [
        mkEntry("c1", "credit", 1000, "2026-11-15"),
        mkEntry("pay1", "payment", 400, "2026-11-20"),
      ],
      now
    );
    expect(res[0].status).toBe("partial");
    expect(res[0].display_state).toBe("broken");
  });

  it("6. over-payment caps paid_pkr at promised_amount_pkr", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-12-05", 1000)],
      [
        mkEntry("c1", "credit", 1000, "2026-11-20"),
        mkEntry("pay1", "payment", 1500, "2026-11-28"),
      ],
      now
    );
    expect(res[0].paid_pkr).toBe(1000);
    expect(res[0].remaining_pkr).toBe(0);
    expect(res[0].status).toBe("kept");
  });

  it("7. single large payment cascades FIFO across 3 promises", () => {
    const res = recomputePromises(
      [
        mkPromise("p1", "c1", "2026-11-15", 500),
        mkPromise("p2", "c2", "2026-11-25", 1000),
        mkPromise("p3", "c3", "2026-12-10", 800),
      ],
      [
        mkEntry("c1", "credit", 500, "2026-11-01"),
        mkEntry("c2", "credit", 1000, "2026-11-10"),
        mkEntry("c3", "credit", 800, "2026-11-20"),
        mkEntry("pay1", "payment", 1800, "2026-11-28"),
      ],
      now
    );
    const byId = Object.fromEntries(res.map((r) => [r.id, r]));
    expect(byId.p1).toMatchObject({ paid_pkr: 500, status: "kept", display_state: "kept_late" });
    expect(byId.p2).toMatchObject({ paid_pkr: 1000, status: "kept", display_state: "kept_late" });
    expect(byId.p3).toMatchObject({ paid_pkr: 300, remaining_pkr: 500, status: "partial", display_state: "partial" });
  });

  it("8. payment BEFORE a promise's source entry occurred_on is NOT allocated to it", () => {
    const res = recomputePromises(
      [mkPromise("p_later", "c_later", "2026-12-10", 1000)],
      [
        mkEntry("pay_early", "payment", 1000, "2026-11-05"),
        mkEntry("c_later", "credit", 1000, "2026-11-20"),
      ],
      now
    );
    expect(res[0]).toMatchObject({
      paid_pkr: 0,
      remaining_pkr: 1000,
      status: "open",
      display_state: "open",
    });
  });

  it("9. payment on the SAME day as source entry IS allocated", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-12-10", 1000)],
      [
        mkEntry("c1", "credit", 1000, "2026-11-20"),
        mkEntry("pay1", "payment", 500, "2026-11-20"),
      ],
      now
    );
    expect(res[0]).toMatchObject({ paid_pkr: 500, status: "partial" });
  });

  it("10. voiding a payment restores promise back to open/broken", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-11-25", 1000)],
      [
        mkEntry("c1", "credit", 1000, "2026-11-15"),
        mkEntry("pay1", "payment", 1000, "2026-11-24", "void"),
      ],
      now
    );
    expect(res[0]).toMatchObject({
      paid_pkr: 0,
      remaining_pkr: 1000,
      status: "open",
      display_state: "broken",
      resolved_by_entry_id: null,
      resolved_at: null,
    });
  });

  it("11. voiding source credit entry marks promise void and frees payment for next promise", () => {
    const res = recomputePromises(
      [
        mkPromise("p1", "c1", "2026-11-20", 1000),
        mkPromise("p2", "c2", "2026-12-05", 1000),
      ],
      [
        mkEntry("c1", "credit", 1000, "2026-11-10", "void"),
        mkEntry("c2", "credit", 1000, "2026-11-12", "recorded"),
        mkEntry("pay1", "payment", 1000, "2026-11-25", "recorded"),
      ],
      now
    );
    const byId = Object.fromEntries(res.map((r) => [r.id, r]));
    expect(byId.p1).toMatchObject({ status: "void", display_state: "void", paid_pkr: 0 });
    expect(byId.p2).toMatchObject({ status: "kept", display_state: "kept_on_time", paid_pkr: 1000 });
  });

  it("12. partial payment then completing payment sets resolved_by_entry_id to completing payment", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-12-05", 1000)],
      [
        mkEntry("c1", "credit", 1000, "2026-11-10"),
        mkEntry("pay1", "payment", 300, "2026-11-15"),
        mkEntry("pay2", "payment", 700, "2026-11-28"),
      ],
      now
    );
    expect(res[0]).toMatchObject({
      paid_pkr: 1000,
      status: "kept",
      resolved_by_entry_id: "pay2",
      resolved_at: "2026-11-28",
      display_state: "kept_on_time",
    });
  });

  it("13. unpaid promise due today is still open (not broken)", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-11-30", 500)],
      [mkEntry("c1", "credit", 500, "2026-11-20")],
      now
    );
    expect(res[0].status).toBe("open");
    expect(res[0].display_state).toBe("open");
  });

  it("14. unpaid promise due yesterday is broken", () => {
    const res = recomputePromises(
      [mkPromise("p1", "c1", "2026-11-29", 500)],
      [mkEntry("c1", "credit", 500, "2026-11-20")],
      now
    );
    expect(res[0].status).toBe("open");
    expect(res[0].display_state).toBe("broken");
  });

  it("15. out-of-order promises are still allocated strictly FIFO by promised_date", () => {
    const res = recomputePromises(
      [
        mkPromise("p_second", "c2", "2026-12-10", 1000),
        mkPromise("p_first", "c1", "2026-11-28", 1000),
      ],
      [
        mkEntry("c1", "credit", 1000, "2026-11-10"),
        mkEntry("c2", "credit", 1000, "2026-11-12"),
        mkEntry("pay1", "payment", 1000, "2026-11-27"),
      ],
      now
    );
    const byId = Object.fromEntries(res.map((r) => [r.id, r]));
    expect(byId.p_first.status).toBe("kept");
    expect(byId.p_second.status).toBe("open");
  });
});
