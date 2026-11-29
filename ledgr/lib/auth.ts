import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const scryptAsync = promisify(scryptCallback);

export const SESSION_COOKIE_NAME = "ledgr_session";
export const LANG_COOKIE_NAME = "ledgr_lang";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
const SCRYPT_KEY_LENGTH = 64;

export interface SessionPayload {
  shopId: string;
  shopName: string;
  ownerName: string;
  phone: string;
  isDemo: boolean;
}

/**
 * Hashes a 4-6 digit PIN using node:crypto scrypt with a unique 16-byte salt.
 * Format: "scrypt$<saltHex>$<derivedKeyHex>"
 */
export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(pin, salt, SCRYPT_KEY_LENGTH)) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

/**
 * Verifies a PIN against a stored scrypt hash using constant-time comparison.
 */
export async function verifyPin(pin: string, storedHash: string): Promise<boolean> {
  if (!pin || !storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (expectedBuf.length !== SCRYPT_KEY_LENGTH) return false;

  const derivedBuf = (await scryptAsync(pin, salt, SCRYPT_KEY_LENGTH)) as Buffer;
  if (derivedBuf.length !== expectedBuf.length) return false;

  return timingSafeEqual(derivedBuf, expectedBuf);
}

function getSecretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "SESSION_SECRET must be set and at least 32 characters long"
    );
  }
  return new TextEncoder().encode(secret);
}

/**
 * Signs a JWT session token using jose (HS256).
 */
export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    shopId: payload.shopId,
    shopName: payload.shopName,
    ownerName: payload.ownerName,
    phone: payload.phone,
    isDemo: payload.isDemo,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer("ledgr")
    .setAudience("ledgr-shop")
    .setSubject(payload.shopId)
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getSecretKey());
}

/**
 * Verifies a JWT session token using jose. Returns null on any invalid/expired token.
 */
export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      issuer: "ledgr",
      audience: "ledgr-shop",
    });

    if (
      typeof payload.shopId !== "string" ||
      typeof payload.shopName !== "string" ||
      typeof payload.ownerName !== "string" ||
      typeof payload.phone !== "string" ||
      typeof payload.isDemo !== "boolean"
    ) {
      return null;
    }

    return {
      shopId: payload.shopId,
      shopName: payload.shopName,
      ownerName: payload.ownerName,
      phone: payload.phone,
      isDemo: payload.isDemo,
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await signSessionToken(payload);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

/**
 * Extracts client IP from standard proxy headers for rate-limit logging.
 */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}
