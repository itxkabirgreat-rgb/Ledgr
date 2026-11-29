import { getSql } from "./db";
import { hashIp } from "./rateLimit";

const PUBLIC_WINDOW_MS = 15 * 60 * 1000; // 15-minute buckets
const PUBLIC_MAX_REQUESTS = 30;

/**
 * Atomic per-IP-hash rate limiter backed by `public_rate` table (Migration 003).
 * Uses fixed 15-minute buckets so no raw IP is ever stored.
 */
export async function checkPublicRateLimit(options: {
  ip: string;
  scope: string;
  maxRequests?: number;
  now?: Date;
}): Promise<{ allowed: boolean; count: number; retryAfterSeconds: number }> {
  const now = options.now ?? new Date();
  const max = options.maxRequests ?? PUBLIC_MAX_REQUESTS;
  const ipHash = hashIp(options.ip, process.env.SESSION_SECRET ?? "");
  const bucket = `${options.scope}:${ipHash}`;

  const windowStartMs =
    Math.floor(now.getTime() / PUBLIC_WINDOW_MS) * PUBLIC_WINDOW_MS;
  const windowStartIso = new Date(windowStartMs).toISOString();
  const windowEndMs = windowStartMs + PUBLIC_WINDOW_MS;
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((windowEndMs - now.getTime()) / 1000)
  );

  const sql = getSql();
  const rows = (await sql`
    INSERT INTO public_rate (bucket, window_start, count)
    VALUES (${bucket}, ${windowStartIso}::timestamptz, 1)
    ON CONFLICT (bucket, window_start)
    DO UPDATE SET count = public_rate.count + 1
    RETURNING count
  `) as { count: number }[];

  const count = Number(rows[0]?.count ?? 1);
  return {
    allowed: count <= max,
    count,
    retryAfterSeconds,
  };
}
