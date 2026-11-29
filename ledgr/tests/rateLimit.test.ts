import { describe, expect, it } from "vitest";
import { evaluateLockout, hashIp } from "@/lib/rateLimit";

describe("lib/rateLimit", () => {
  const now = new Date("2026-11-28T10:00:00Z");

  it("allows up to 4 failed attempts and locks on the 5th within 15 minutes", () => {
    const fourFails = [
      new Date("2026-11-28T09:50:00Z"),
      new Date("2026-11-28T09:52:00Z"),
      new Date("2026-11-28T09:54:00Z"),
      new Date("2026-11-28T09:56:00Z"),
    ];
    const notLocked = evaluateLockout(fourFails, now);
    expect(notLocked.locked).toBe(false);
    expect(notLocked.remainingAttempts).toBe(1);

    const fiveFails = [...fourFails, new Date("2026-11-28T09:58:00Z")];
    const locked = evaluateLockout(fiveFails, now);
    expect(locked.locked).toBe(true);
    expect(locked.remainingAttempts).toBe(0);
    // Oldest of the 5 was at 09:50 -> unlocks at 10:05 -> 300s remaining
    expect(locked.retryAfterSeconds).toBe(300);
  });

  it("ignores failed attempts older than 15 minutes", () => {
    const oldFails = [
      new Date("2026-11-28T09:30:00Z"),
      new Date("2026-11-28T09:35:00Z"),
      new Date("2026-11-28T09:40:00Z"),
      new Date("2026-11-28T09:44:00Z"),
      new Date("2026-11-28T09:55:00Z"),
    ];
    const status = evaluateLockout(oldFails, now);
    expect(status.locked).toBe(false);
    expect(status.failedCount).toBe(1);
  });

  it("hashes IP deterministically without exposing raw IP", () => {
    const h = hashIp("203.0.113.10", "test-secret");
    expect(h).toHaveLength(64);
    expect(h).not.toContain("203.0.113.10");
  });
});
