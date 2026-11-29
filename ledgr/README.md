# Ledgr

**Speak. Ledgr records.** · **Bolo. Ledgr likh dega.**

A voice-first *udhaar* (credit) ledger for kiryana and small neighborhood shops in Pakistan. Built for the **GDG on Campus COMSATS Lahore — Problem to Product** hackathon (*Theme: Business & Financial Inclusion*).

> **Live Demo:** `[TODO: add Vercel production URL]`

---

## Problem & Who Has It

Neighborhood kiryana shopkeepers across Pakistan extend daily credit (*udhaar*) to regular families and workers. Most still track balances in paper *bahi-khata* notebooks or typing-heavy mobile apps, which leads to missed entries during rush hours, disputes over amounts, and social awkwardness when asking neighbors to pay on time.

Ledgr's promise: **zero typing, proof of every entry, and calm help deciding whom to trust.**

### Competitor Comparison
`[TODO: my real comparison]`

---

## Tech Stack

- **Framework:** Next.js `16.4.6` (App Router, TypeScript, `proxy.ts` boundary auth)
- **Styling:** Tailwind CSS `4.3.5` (mobile-first at `360px`, light/dark tokens, RTL logical properties)
- **Database:** Neon Serverless Postgres via `@neondatabase/serverless` `1.2.1` (parameterized tagged-template SQL, no ORM)
- **Validation & Auth:** `zod` `4.6.7`, `jose` `6.2.18` (HS256 httpOnly JWT cookie), `node:crypto` `scrypt` (per-user salted PIN hashing + `timingSafeEqual`)
- **AI (Phase 2+):** `@google/genai` `3.6.1` server-side only (`GEMINI_MODEL` via env)
- **Testing:** `vitest` `5.1.2`
- **Deployment:** Vercel + Neon

---

## Folder Structure

```text
ledgr/
├── app/
│   ├── api/
│   │   ├── auth/{register,login,logout,demo,reset-demo}/
│   │   ├── customers/ & customers/[id]/
│   │   ├── entries/ & entries/[id]/void/
│   │   └── shop/settings/
│   ├── demo/                  # One-tap demo login
│   ├── login/                 # Sign in + Create shop
│   ├── shop/                  # Authenticated dashboard, customers, customer detail, settings
│   ├── icon.tsx, apple-icon.tsx, opengraph-image.tsx, manifest.ts
│   └── page.tsx               # Public landing page
├── components/                # Logo, AppShell, LanguageToggle, StatusChip, ToastProvider
├── db/
│   └── schema.sql             # Complete canonical PostgreSQL schema (11 tables + indexes)
├── lib/                       # Pure business logic (balance, promises, aging, names, phone, dates, rateLimit, i18n, auth, db, schemas, features)
├── scripts/
│   ├── migrate.ts             # Idempotent schema runner
│   └── seed.ts                # Idempotent Demo Kiryana Store seeder
├── tests/                     # Vitest unit tests
└── proxy.ts                   # Next.js 16 route protection for /shop/*
```

---

## Local Setup

**Prerequisites:** Node.js `>= 22.12.0` (required by Vitest 5) and a Neon Postgres database.

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Fill in DATABASE_URL and SESSION_SECRET (openssl rand -hex 32)

# 3. Apply canonical database schema (idempotent)
npm run db:migrate

# 4. Seed fictional demo shop (idempotent)
npm run db:seed

# 5. Run unit tests and typecheck
npm test
npm run typecheck

# 6. Start dev server
npm run dev
```

---

## Demo Notes & Demo Login

- **One-Tap Demo URL:** `/demo`
- **Manual Demo Login (`/login`):**
  - Shop: **Demo Kiryana Store** *(100% fictional data)*
  - Mobile: `0300 1234567`
  - PIN: `1234`
- **Included Scenarios:** 10 fictional customers (Urdu & Roman Urdu names), 59 entries across the last 90 days (relative dates), reliable payer, chronic late payer, brand-new customer, disputed entry, open/broken/partial/kept promises, and 2 pending confirmations.
- **Reset Demo:** Tap **Reset Demo** in the top banner or Settings to restore the fresh dataset (restricted to `is_demo = true` shops).

---

## Evaluation & User Validation

### Shopkeeper Interviews
| Shopkeeper | Location | Current Method | Key Pain Point | Notes |
| --- | --- | --- | --- | --- |
| `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` |

### Timing & Accuracy Tests
| Metric | Target | Measured Result | Sample Size |
| --- | --- | --- | --- |
| Voice entry end-to-end latency | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` |
| Roman-Urdu / Urdu extraction accuracy | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` |
| Manual entry time (baseline) | `[TODO: real data]` | `[TODO: real data]` | `[TODO: real data]` |

---

## Deployment Checklist (Vercel + Neon)

1. Create a Neon Postgres project and copy the pooled connection string (`DATABASE_URL`).
2. Import the GitHub repository into Vercel and add environment variables:
   - `DATABASE_URL`
   - `SESSION_SECRET` (`openssl rand -hex 32`)
   - `APP_URL` (your production `https://<project>.vercel.app` URL)
   - `GEMINI_API_KEY` (server-only; required starting Phase 2)
   - `GEMINI_MODEL` (default `gemini-3.8-flash` — VERIFY at https://ai.google.dev/gemini-api/docs/models)
   - `AI_DAILY_CAP` (`200`)
   - `EVAL_ENABLED` (`false`)
3. Run migration & seed against the production Neon DB:
   ```bash
   DATABASE_URL="..." npm run db:migrate
   DATABASE_URL="..." npm run db:seed
   ```
4. Deploy on Vercel and run the smoke test:
   - Visit `/` -> toggle EN/اردو -> verify zero horizontal overflow at `360px`
   - Tap **Try Demo Shop** (`/demo`) -> lands on `/shop` with non-zero Total Receivable and Overdue Promises
   - Open a customer -> add credit, add payment, void entry -> confirm balance updates immediately
   - Tap **Reset Demo** -> verify fresh seed restores cleanly
   - Register a new shop at `/login` -> attempt `POST /api/auth/reset-demo` -> confirm `403`
   - Open another shop's customer UUID -> confirm `404`
   - Enter 5 wrong PINs on `/login` -> confirm 15-minute lockout (`429`)
