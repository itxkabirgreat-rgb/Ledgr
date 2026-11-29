# Ledgr Phase 2 Test Report Template

*Fill in the `Actual` column only after executing each check yourself. Never fabricate results.*

| Check ID | Description | Command / Action | Expected | Actual |
| --- | --- | --- | --- | --- |
| T-01 | Migration 002 idempotency (Neon test branch) | Run `db/migrations/002_phase2.sql` twice in Neon SQL Editor | Both runs succeed with 0 errors; `promises.paid_pkr` and `entries.client_request_id` exist | `[TODO: fill after running]` |
| T-02 | TypeScript strict check | `npm run typecheck` | Exit code 0, zero TS errors | `[TODO: fill after running]` |
| T-03 | Phase 1 + Phase 2 unit & contract tests | `npm test` | All test files pass (0 failed) | `[TODO: fill after running]` |
| T-04 | Production build | `npm run build` | Exit code 0, `/shop/record`, `/api/voice/parse`, `/admin/eval`, `/api/eval/run` compiled | `[TODO: fill after running]` |
| T-05 | Abuse: unauthenticated `/api/voice/parse` | `POST /api/voice/parse` without cookie | HTTP `401 Unauthorized` | `[TODO: fill after running]` |
| T-06 | Abuse: malformed JSON body | `POST /api/voice/parse` with `{bad` | HTTP `400` with safe error message | `[TODO: fill after running]` |
| T-07 | Abuse: oversize audio (>1.2 MB base64) | `POST /api/voice/parse` with >1.4 MB payload | HTTP `413 Payload Too Large` | `[TODO: fill after running]` |
| T-08 | Abuse: wrong HTTP method | `GET /api/voice/parse` | HTTP `405 Method Not Allowed` | `[TODO: fill after running]` |
| T-09 | Abuse: cross-shop customer ID (IDOR) | `POST /api/entries` with another shop's customer UUID | HTTP `404` | `[TODO: fill after running]` |
| T-10 | Scenario S1 (credit + tomorrow promise) | Type/speak `"Ali ko do kilo cheeni aur dahi, pandrah sau likh do, kal tak de dega"` | Credit Rs 1,500, items cheeni & dahi, promise = tomorrow | `[TODO: fill after running]` |
| T-11 | Scenario S2 (payment + FIFO allocation) | Type/speak `"Bilal ne paanch sau de diye"` | Payment Rs 500, FIFO allocated to Bilal's oldest open promise | `[TODO: fill after running]` |
| T-12 | Scenario S3 (past-tense `kal`) | Type/speak `"Kal Ali ne paanch sau de diye the"` | Payment Rs 500, `occurred_on` = YESTERDAY (not tomorrow) | `[TODO: fill after running]` |
| T-13 | Scenario S4 (ambiguous two Alis) | Type/speak `"Ali ko teen sau ka atta likh do"` with 2 Alis | Ambiguous candidate picker shown; Save disabled until chosen | `[TODO: fill after running]` |
| T-14 | Scenario S5 (missing amount) | Type/speak `"Nadeem ko cheeni aur chai patti likh do"` | Amount highlighted amber with text label; Save disabled; clarifying question shown | `[TODO: fill after running]` |
| T-15 | Scenario S6 (8-second Undo after payment) | Click **Undo** within 8s after saving payment | Entry voided, balance & promise state restored | `[TODO: fill after running]` |
| T-16 | Double-tap Save idempotency | Click Confirm & Save rapidly twice (same `client_request_id`) | Exactly 1 entry created in DB | `[TODO: fill after running]` |
| T-17 | Failure fallback (mic denied / invalid key) | Deny mic permission or set invalid `GEMINI_API_KEY` | Friendly error shown; typed fallback still works; no crash | `[TODO: fill after running]` |
| T-18 | 360 px RTL layout check | Open `/shop/record` at 360 px in Urdu RTL | Zero horizontal overflow; all touch targets >= 48 px | `[TODO: fill after running]` |
| T-19 | Eval harness (3 runs) | Open `/admin/eval` with `EVAL_ENABLED=true`, run 3x | Report min–max accuracy range across 3 runs | `[TODO: fill after running]` |
