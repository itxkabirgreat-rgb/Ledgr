# Ledgr

**Speak. Ledgr records.** · **Bolo. Ledgr likh dega.**

A voice-first *udhaar* (credit) ledger for kiryana and small neighborhood shops in Pakistan. Built for the **GDG on Campus COMSATS Lahore — Problem to Product** hackathon (*Theme: Business & Financial Inclusion*).

- **Live App:** `[TODO: add your final Vercel production URL, e.g. https://ledgr-theta-wine.vercel.app]`
- **Demo One-Tap URL:** `/demo` (or manual login at `/login` — Mobile `0300 1234567`, PIN `1234`)

---

## Problem & Who Has It

Neighborhood kiryana shopkeepers across Pakistan extend daily credit (*udhaar*) to regular families and workers. Most still track credit in paper *bahi-khata* notebooks or typing-heavy apps, which leads to missed entries during rush hours, disputes over amounts, awkwardness when asking neighbors to pay, and guesswork about whom to trust.

Ledgr's promise: **zero typing, proof of every entry, and calm help deciding whom to trust.**

### Comparison with Existing Apps

| Capability | Ledgr | Existing Paper / Mobile Apps |
| --- | --- | --- |
| Voice-first Urdu / Roman Urdu entry | Yes (16 kHz WAV + typed fallback) | `[TODO: my real comparison]` |
| Customer confirmation proof link | Yes (no-login `/c/[token]` + WhatsApp) | `[TODO: my real comparison]` |
| Promise tracking & Counter Advisor | Yes (FIFO allocation + transparent score) | `[TODO: my real comparison]` |
| Bahi-khata photo import | Yes (reviewable, duplicate-checked) | `[TODO: my real comparison]` |

---

## Features Built

- **F1 Voice Entry + Promise Capture (`/shop/record`):** 16 kHz mono WAV capture (25 s max) + always-visible typed fallback + 6 sample chips, Urdu/Roman-Urdu/Punjabi parsing, Confirm Card with confidence flags, idempotent save (`client_request_id`), and 8-second Undo.
- **F2 Counter Advisor (`/api/advisor/[customerId]`):** Pure deterministic 0–100 score with named weights, transparent factor breakdown, suggested credit limit, and non-blocking inline warning chip ("Give Anyway" always available).
- **F3 Customer Confirmation Link (`/c/[token]`):** Cryptographic 32-byte base64url token (only SHA-256 stored), resend rotation, 7-day expiry, no-login bilingual EN/Urdu RTL page, one-time response (`confirmed` or `disputed`), and Dashboard **Needs Attention**.
- **F4 Bahi-Khata Photo Import (`/shop/import`):** Up to 3 client-compressed JPEGs, Gemini vision extraction, code-assembled dates, duplicate detection, customer merge preview, totals check, and atomic commit.
- **F5 Tone-Aware Reminders (`/api/reminders/draft`):** `soft`/`neutral`/`firm` drafts in Roman Urdu, Urdu, or English with strict safety deny-lists, `<= 280` chars, exact Rs amount check, 3-day warning, and deterministic template fallback.
- **F7 Ask Ledgr + Daily Briefing (`/shop/ask`, `/api/briefing`):** Read-only shop-scoped function calling with invented-number verification fallback, cached daily briefing, and `speechSynthesis` audio playback with graceful Urdu fallback.
- *(STRETCH F6 Supplier Bill Margin Alert was intentionally not built so zero unfinished features or dead links exist.)*

---

## Tech Stack

- **Framework:** Next.js `16.4.6` (App Router, TypeScript, `proxy.ts` boundary auth)
- **Styling:** Tailwind CSS `4.3.5` (mobile-first at `360 px`, light/dark tokens, RTL CSS logical properties, `Sora` + `Inter` + `Noto Naskh Arabic`)
- **Database:** Neon Serverless Postgres via `@neondatabase/serverless` `1.2.1` (parameterized SQL, no ORM)
- **AI:** `@google/genai` `3.6.1` server-side only (`GEMINI_MODEL` via env; `GeminiClient` interface with `RealGeminiClient` and `FakeGeminiClient`)
- **Security & Validation:** `zod` `4.6.7`, `jose` `6.2.18` (HS256 httpOnly JWT cookie), `node:crypto` `scrypt` + `timingSafeEqual`, 5-attempt/15-min login lockout, per-shop `ai_usage` daily cap, `public_rate` IP-hash limiter, baseline security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`)
- **Testing:** `vitest` `5.1.2`

*(Note on CSP: a strict Content-Security-Policy header is intentionally omitted in `next.config.ts` to avoid breaking Next.js inline hydration scripts and `next/font` without nonce plumbing.)*

---

## Folder Structure

```text
ledgr/
├── app/
│   ├── api/{auth,customers,entries,voice,confirm,reminders,advisor,import,ask,briefing,eval,shop}/
│   ├── c/[token]/               # Public no-login confirmation page (noindex)
│   ├── admin/eval/              # 40-case eval harness (EVAL_ENABLED=true only)
│   ├── demo/, login/, page.tsx
│   └── shop/{page,customers,record,import,ask,settings}/
├── components/                  # Logo, AppShell, LanguageToggle, StatusChip, ToastProvider, BriefingCard
├── db/
│   ├── schema.sql               # Complete canonical schema (13 tables + indexes)
│   └── migrations/              # 002_phase2.sql, 003_phase34.sql + rollbacks
├── docs/                        # fixture-derivation.md, audio-test-template.csv, i18n-review.md, SUBMISSION_KIT.md
├── lib/                         # Pure business logic + GeminiClient + WAV codec + tools
├── public/samples/              # Fictional bahi-khata sample page
├── scripts/                     # migrate.ts, seed.ts, security-audit.mjs
├── tests/                       # Vitest unit, contract, and failure-injection suites + 40 fixtures
├── proxy.ts                     # Next.js 16 route guard for /shop/*
└── TEST_REPORT.md               # Verification report template
```

---

## Local Setup

```bash
npm install
cp .env.example .env.local       # Set DATABASE_URL, SESSION_SECRET (32+ chars), GEMINI_API_KEY, GEMINI_MODEL
npm run db:migrate               # Applies full db/schema.sql (idempotent)
npm run db:seed                  # Seeds Demo Kiryana Store (idempotent)
npm run typecheck
npm test
npm run build
npm run dev
```

---

## Demo Login & 90-Second Demo Script

- **One-Tap Demo:** `/demo` → **Demo Kiryana Store** (`0300 1234567`, PIN `1234`, 10 fictional customers, 59 entries across 90 days). Tap **Reset Demo** in the top banner anytime.
- **End-to-End Demo Flow:** Speak/type on `/shop/record` → inspect inline Counter Advisor chip → Confirm & Save → click **Ask customer to confirm** → open `/c/[token]` in a private window → confirm → return to shop and see `Confirmed` badge + updated balance → draft a tone-aware reminder → ask Ledgr a question on `/shop/ask` and play the Daily Briefing.

---

## Evaluation & Validation

### Text Eval Harness (40 Hand-Derived Cases, Fixed `now = 2026-11-30`)
| Metric | Run 1 | Run 2 | Run 3 | Range |
| --- | --- | --- | --- | --- |
| Intent | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` |
| Customer | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` |
| Amount | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` |
| Resolved Dates | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` |

### Real Spoken Audio Accuracy (30 Utterances — `docs/audio-test-template.csv`)
- `[TODO: real audio accuracy]`

### Head-to-Head Timing (Voice vs Manual Typing)
| Method | Avg Seconds per Entry | Sample Size |
| --- | --- | --- |
| Ledgr Voice Entry | `[TODO: real data]` | `[TODO: real data]` |
| Manual Typing | `[TODO: real data]` | `[TODO: real data]` |

### Shopkeeper Interviews
- `[TODO: real data]`

---

## Limitations, Privacy & Transparency

- **Limitations:** Browser `speechSynthesis` Urdu voice availability varies by OS/browser (Ledgr detects missing Urdu voices and falls back to large-type text). Handwritten photo OCR accuracy depends on lighting and legibility, so every row requires human review before commit.
- **Privacy & Safety:** All queries are strictly scoped by `shop_id` from the signed `httpOnly` JWT. Audio and full transcripts are never logged. Confirmation links store only SHA-256 hashes and disclose only the single entry's minimal details. Counter Advisor scores use only that shop's own records and never block a shopkeeper's decision.
- **Transparency Note:** AI coding assistance was used during development; all architecture, business rules, prompts, security checks, and code were reviewed, tested, and deployed by the author.
