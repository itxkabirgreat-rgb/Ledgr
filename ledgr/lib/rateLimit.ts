import { createHmac } from "node:crypto";

/**
 * Login lockout policy: 5 failed attempts per phone per 15 minutes.
 */

export const LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_WINDOW_MINUTES = 15;

export interface LockoutStatus {
  locked: boolean;
  failedCount: number;
  remainingAttempts: number;
  retryAfterSeconds: number;
}

/**
 * Evaluates whether a phone is currently locked out based on recent failed attempt timestamps.
 * Pure function taking `now` for deterministic tests.
 */
export function evaluateLockout(
  failedTimestamps: readonly (Date | string)[],
  now: Date = new Date(),
  options?: { maxAttempts?: number; windowMinutes?: number }
): LockoutStatus {
  const maxAttempts = options?.maxAttempts ?? LOGIN_MAX_FAILED_ATTEMPTS;
  const windowMinutes = options?.windowMinutes ?? LOGIN_LOCKOUT_WINDOW_MINUTES;
  const windowMs = windowMinutes * 60 * 1000;
  const nowMs = now.getTime();
  const cutoffMs = nowMs - windowMs;

  const recentFailedMs = failedTimestamps
    .map((ts) => (ts instanceof Date ? ts.getTime() : new Date(ts).getTime()))
    .filter((ms) => !Number.isNaN(ms) && ms > cutoffMs && ms <= nowMs + 5000)
    .sort((a, b) => a - b);

  const failedCount = recentFailedMs.length;
  const locked = failedCount >= maxAttempts;

  if (!locked) {
    return {
      locked: false,
      failedCount,
      remainingAttempts: Math.max(0, maxAttempts - failedCount),
      retryAfterSeconds: 0,
    };
  }

  // The oldest attempt among the most recent `maxAttempts` failures determines when the lockout lifts
  const blockingAttemptMs = recentFailedMs[failedCount - maxAttempts];
  const unlockAtMs = blockingAttemptMs + windowMs;
  const retryAfterSeconds = Math.max(1, Math.ceil((unlockAtMs - nowMs) / 1000));

  return {
    locked: true,
    failedCount,
    remainingAttempts: 0,
    retryAfterSeconds,
  };
}

/**
 * Hashes a client IP address with HMAC-SHA256 so raw IPs are never stored in login_attempts.
 */
export function hashIp(ip: string, secret: string): string {
  return createHmac("sha256", secret || "ledgr-ip-salt")
    .update(ip || "unknown")
    .digest("hex");
}
