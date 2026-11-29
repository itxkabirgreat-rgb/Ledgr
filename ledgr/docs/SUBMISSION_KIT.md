# Ledgr — Hackathon Submission Kit

## 1. 90-Second Demo Video Storyboard

| Time | Screen | Narration / Action |
| --- | --- | --- |
| 0:00–0:15 | Landing `/` + EN/اردو toggle | "Kiryana shopkeepers in Pakistan track udhaar on paper or typing-heavy apps. Meet Ledgr: Speak. Ledgr records." Toggle Urdu RTL live at 360 px. |
| 0:15–0:35 | `/demo` → `/shop/record` | One tap into Demo Kiryana Store. Tap Mic (or sample chip): *"Tariq ko do kilo cheeni aur dahi, pandrah sau likh do, kal tak de dega."* Confirm Card shows Rs 1,500, tomorrow's promise date, and inline Counter Advisor chip. Save + show 8s Undo. |
| 0:35–0:55 | Confirm Link → Private Window `/c/[token]` | Tap **Ask customer to confirm**, open link in private window (no login), tap **Yes, this is correct**. Return to shop: entry flips to `Confirmed` with timestamp. |
| 0:55–1:10 | `/shop/customers/[id]` | Show **Should I give udhaar?** transparent score & factors, then generate a polite Roman-Urdu reminder and show the prefilled WhatsApp link. |
| 1:10–1:25 | `/shop/import` & `/shop/ask` | Show Bahi-Khata photo import review table (totals check + duplicate warning) and Ask Ledgr answering *"Who owes the most?"* + Daily Briefing. |
| 1:25–1:30 | `/` Closing | "Zero typing, proof of every entry, calm collections. Live now on Vercel + Neon." |

---

## 2. 5-Slide Pitch Deck Outline

1. **Title & Promise:** Ledgr — *"Speak. Ledgr records."* / *"Bolo. Ledgr likh dega."* (Theme 04: Business & Financial Inclusion).
2. **The Problem:** Paper *bahi-khata* & typing apps fail during rush hours → unrecorded credit, disputes, awkward reminders, and bad-debt risk (`[TODO: insert real shopkeeper interview quotes]`).
3. **The Solution (F1–F5 + F7):** Voice entry with promise capture, no-login customer confirmation links, tone-aware WhatsApp reminders, transparent Counter Advisor, Bahi-Khata photo import, and Ask Ledgr + Daily Briefing.
4. **Engineering & Safety:** Next.js 16 + Neon Postgres + Gemini Flash (server-only); code computes every rupee, balance, score, and date (LLM only extracts/phrases with Zod + number post-checks); SHA-256 tokens, IDOR scoping, atomic transactions, graceful fallbacks.
5. **Validation & Live Demo:** Eval accuracy range (`[TODO: 3-run range]`), spoken audio test (`[TODO: real data]`), live link + public GitHub repo.

---

## 3. Draft Hackathon Submission Form Text

- **Project Title:** Ledgr — Voice-First Udhaar Ledger for Kiryana Shops
- **Theme:** 04 — Business & Financial Inclusion
- **Short Summary:** Ledgr lets neighborhood kiryana shopkeepers in Pakistan record *udhaar* (credit), payments, and repayment promises by speaking in Urdu, Roman Urdu, or Punjabi — with zero typing. Every entry can be verified by the customer via a one-tap WhatsApp confirmation link, overdue balances trigger polite tone-aware reminders, a transparent Counter Advisor helps decide whom to trust, paper *bahi-khata* pages import via photo review, and Ask Ledgr answers balance questions directly from live shop data. Validation: `[TODO: add real interview count, eval accuracy range, and timing comparison]`.
- **Live URL:** `[TODO: https://ledgr-theta-wine.vercel.app]`
- **GitHub Repo:** `https://github.com/itxkabirgreat-rgb/Ledgr`

---

## 4. Hostile-Judge 15-Point Audit

1. **Confusing first screen?** Solved: clear tagline, 1-tap "Try Demo Shop", EN/Urdu toggle immediately above the fold.
2. **Dead links in navigation?** Solved: `lib/features.ts` gates every nav item; unbuilt stretch F6 has zero links.
3. **Slow or failing AI crashes the app?** Solved: 20 s timeout, 1 repair retry, friendly message + typed/manual fallback everywhere.
4. **LLM invents money or dates?** Solved: Gemini outputs only `DateExpr` and structured facts; code computes all PKR balances, dates, scores, and verifies every number in Ask/Advisor/Briefing answers.
5. **Broken Urdu / RTL overflow at 360 px?** Solved: `Noto Naskh Arabic` in all font stacks, CSS logical properties (`ps-`, `pe-`, `text-start`), `overflow-x: hidden`.
6. **Public `/c/[token]` leaks shop data?** Solved: returns only shop name, date, items, amount, type; `noindex`; identical generic page for unknown/expired/voided/malformed tokens.
7. **Token stored in plaintext?** Solved: only SHA-256 `token_hash` stored; resend rotates hash and kills old link.
8. **Cross-shop IDOR?** Solved: every SQL query filters by `session.shopId` from the verified `httpOnly` JWT; `scripts/security-audit.mjs` sweeps all routes.
9. **Double-tap creates duplicate entries?** Solved: `client_request_id` UUID + partial unique index `(shop_id, client_request_id)`.
10. **Abusive/shaming reminder text?** Solved: EN/Roman-Urdu/Urdu deny-lists + `<= 280` chars + exact Rs amount check + safe template fallback.
11. **Advisor blocks shopkeeper's freedom?** Solved: advisory only — **"Give Anyway & Save Credit"** is always available.
12. **Photo import saves bad OCR silently?** Solved: nothing writes until review & Confirm; duplicates, struck rows, and low-confidence cells are deselected and labeled.
13. **Demo shop gets messy from judge clicks?** Solved: one-tap **Reset Demo** (restricted to `is_demo = true`).
14. **Secrets leaked in repo?** Solved: `.gitignore` ignores `.env*`, server-only `GEMINI_API_KEY`, pre-submission secret scan below.
15. **Fabricated stats in README?** Solved: every validation table uses explicit `[TODO: real data]` placeholders.

---

## 5. Pre-Submission Checklist & Secret Scan

- [ ] Test live link on a real mobile phone (360 px) and in an Incognito/Private window.
- [ ] Verify `/demo` one-tap login works and **Reset Demo** restores fresh data.
- [ ] Verify GitHub repo is **Public** with steady, clean commits.
- [ ] Run secret scan over full Git history before submitting:

**Windows PowerShell:**
```powershell
git log -p | Select-String -Pattern "AIza[0-9A-Za-z_-]{35}|postgresql://|SESSION_SECRET="
```

**macOS / Linux:**
```bash
git log -p | grep -E "AIza[0-9A-Za-z_-]{35}|postgresql://|SESSION_SECRET=" || echo "Clean: no secrets found"
```
*(If any real `GEMINI_API_KEY` or `DATABASE_URL` ever appeared in git history, rotate the key immediately in Google AI Studio / Neon before submitting!)*
