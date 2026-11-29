import { createHash, randomBytes } from "node:crypto";

export const CONFIRMATION_EXPIRY_DAYS = 7;

/**
 * Generates a cryptographically random 32-byte base64url confirmation token
 * and its SHA-256 hex hash. ONLY `tokenHash` is ever stored in Postgres.
 */
export function generateConfirmationToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashConfirmationToken(rawToken);
  return { rawToken, tokenHash };
}

/**
 * Computes the SHA-256 hex digest of a raw confirmation token.
 */
export function hashConfirmationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Validates that a token from a URL is a plausible base64url string.
 */
export function isValidConfirmationTokenFormat(rawToken: string): boolean {
  return /^[A-Za-z0-9_-]{32,80}$/.test(rawToken);
}

/**
 * Computes the 7-day expiry timestamp ISO string from `now`.
 */
export function computeConfirmationExpiry(now: Date = new Date()): string {
  return new Date(
    now.getTime() + CONFIRMATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();
}
