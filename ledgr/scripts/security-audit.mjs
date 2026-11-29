#!/usr/bin/env node
/**
 * Security sweep script: verifies unauthenticated requests to EVERY private API
 * route return 401, and invalid public confirmation tokens return 404.
 * Usage: node scripts/security-audit.mjs https://your-app.vercel.app
 */

const baseUrl = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");

const protectedEndpoints = [
  ["GET", "/api/customers"],
  ["POST", "/api/customers"],
  ["GET", "/api/customers/11111111-1111-4111-8111-111111111111"],
  ["GET", "/api/entries"],
  ["POST", "/api/entries"],
  ["POST", "/api/entries/11111111-1111-4111-8111-111111111111/void"],
  ["GET", "/api/shop/settings"],
  ["PATCH", "/api/shop/settings"],
  ["POST", "/api/auth/reset-demo"],
  ["POST", "/api/voice/parse"],
  ["POST", "/api/confirm/create"],
  ["POST", "/api/reminders/draft"],
  ["GET", "/api/advisor/11111111-1111-4111-8111-111111111111"],
  ["POST", "/api/import/parse"],
  ["POST", "/api/import/commit"],
  ["POST", "/api/ask"],
  ["GET", "/api/briefing"],
];

let failures = 0;

for (const [method, path] of protectedEndpoints) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify({}),
  });
  const ok = res.status === 401;
  console.log(`${ok ? "PASS" : "FAIL"} ${method} ${path} -> ${res.status} (expected 401)`);
  if (!ok) failures += 1;
}

// Public confirmation endpoint with random token must return 404
const pubRes = await fetch(
  `${baseUrl}/api/confirm/randominvalidtoken12345678901234567890`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ response: "confirmed" }),
  }
);
const pubOk = pubRes.status === 404;
console.log(`${pubOk ? "PASS" : "FAIL"} POST /api/confirm/<random> -> ${pubRes.status} (expected 404)`);
if (!pubOk) failures += 1;

if (failures > 0) {
  console.error(`Security audit failed with ${failures} issue(s).`);
  process.exit(1);
}
console.log("All unauthenticated route security checks passed.");
