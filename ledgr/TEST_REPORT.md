# Ledgr Test Report Template (Phases 2 & 3 Part A)

*Fill in the `Actual` column only after executing each check yourself. Never fabricate results.*

| Check ID | Description | Command / Action | Expected | Actual |
| --- | --- | --- | --- | --- |
| T-01 | Migration 002 idempotency (Neon test branch) | Run `db/migrations/002_phase2.sql` twice in Neon SQL Editor | Both runs succeed with 0 errors; `promises.paid_pkr` and `entries.client_request_id` exist | `[TODO: fill after running]` |
| T-02 | Migration 003 idempotency (Neon test branch) | Run `db/migrations/003_phase34.sql` twice in Neon SQL Editor | Both runs succeed with 0 errors; `briefings` and `public_rate` tables exist | `[TODO: fill after running]` |
| T-03 | TypeScript strict check | `npm run typecheck` | Exit code 0, zero TS errors | `[TODO: fill after running]` |
| T-04 | Phase 1 + 2 + 3A unit & contract tests | `npm test` | All test files pass (0 failed) | `[TODO: fill after running]` |
| T-05 | Production build | `npm run build` | Exit code 0; `/c/[token]`, `/api/confirm/*`, `/api/reminders/draft`, `/api/advisor/[customerId]` compiled | `[TODO: fill after running]` |
| T-06 | Abuse: unauthenticated `/api/voice/parse`, `/api/confirm/create`, `/api/reminders/draft`, `/api/advisor/[id]` | Call each without session cookie | HTTP `401 Unauthorized` on all 4 | `[TODO: fill after running]` |
| T-07 | Abuse: cross-shop IDOR on confirm/reminders/advisor | Call with another shop's entry/customer UUID | HTTP `404` on all 3 | `[TODO: fill after running]` |
| T-08 | P3-S1 Confirm link happy path | Record credit -> Create confirmation link -> Open `/c/[token]` in private window -> Confirm | Shop sees `Confirmed` badge + responded timestamp; `/c/[token]` becomes read-only; second POST returns `409` | `[TODO: fill after running]` |
| T-09 | P3-S2 Dispute path -> Needs attention | Open `/c/[token]` -> click "This is wrong" + note -> check `/shop` | Entry shows `Disputed` + plain-text note; appears in Dashboard "Needs Attention" | `[TODO: fill after running]` |
| T-10 | P3-S3 Expired & random token parity | Open `/c/randomvalidformat...` and an expired/voided token | Identical generic "Link unavailable" page & 404 on API | `[TODO: fill after running]` |
| T-11 | P3-S4 Resend rotates token | Click "Resend link" on pending confirmation | Old link shows "Link unavailable"; new link works | `[TODO: fill after running]` |
| T-12 | P3-S5 Reminder with Gemini down | Draft reminder with invalid `GEMINI_API_KEY` | Deterministic polite template returned (`<=280` chars, exact Rs amount); WhatsApp link opens | `[TODO: fill after running]` |
| T-13 | P3-S6 Advisor chip warns, never blocks | Enter credit larger than `remaining_credit` on `/shop/record` | Amber/red advisor chip warns; button reads "Give Anyway & Save Credit" and still saves | `[TODO: fill after running]` |
| T-14 | 360 px RTL check on `/c/[token]` & `/shop/customers/[id]` | Toggle Urdu RTL at 360 px width | Zero horizontal overflow; all buttons >= 48 px | `[TODO: fill after running]` |
