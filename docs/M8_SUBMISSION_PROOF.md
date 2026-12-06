# M8 — Demo Polish & Submission Proof

Status of the Milestone 8 checklist (spec §7, M8), as of 2026-12-06.

## 1. "Try Sample Malaysian Poster" 1-click button — DONE

- Live on production: https://opportunity-radar-orpin-gamma.vercel.app
- PR #19 (merged d87112d): button on `/` fetches `public/samples/poster-usm-vhack.jpg`
  (1600px / 262KB downscale of the M2 USM fixture) and runs it through the existing
  `/api/posters/analyze` demo mode — no new route.
- Verified on production: 1 tap → preview ~3s → full analysis card ~6s
  (QR `https://vhackusm.com/register`, clash badge, GCal + .ics actions).
- Regression test: `src/lib/__tests__/sample-poster.test.ts` (QR decode + 500KB budget).

## 2. Zero console errors, responsive, fast load — DONE

- Production QA pass (in-app browser, 390×844) covered: landing → sample button →
  analysis card → `/u/demojudge2026` dashboard → Saved filter card → Timetable month
  calendar (day detail) → Profile tab. No console error dialogs, no layout breakage,
  responsive at 390px.
- One real bug found & fixed during QA (PR #20, merged 3b44892): Gemini intermittently
  returned a `category` outside the Zod enum → whole analysis 500'd. Now coerced to
  `other`. Verified 10/10 successful analyze calls on production after deploy.
  This is also a "improved from real-world testing" story for the pitch.

## 3. Pitch proof assets — as far as automatable; user owns the rest

| # | Proof item | Status | Where |
|---|------------|--------|-------|
| 1 | Real messy poster (before) | ✅ ready | `test-fixtures/poster-usm-vhack.png` (real USM poster) or any real forwarded poster in the Telegram chat |
| 2 | Bot reply screenshot (after) | 🔶 user | Capture from the Telegram chat with @OpportunityRadarTelegram_bot (tg chat 986775878) — forward any poster and screenshot the reply card. Optionally re-trigger via a signed webhook replay. |
| 3 | Live dashboard with clash check & QR | ✅ done | `gui-test-screenshots/m8-prod-dashboard-saved-card.png` (clash badge, countdown, QR link, triage buttons, copy chips) |
| 4 | Dashboard + calendar | ✅ done | `gui-test-screenshots/m8-prod-dashboard-timetable-calendar.png` (GCal-synced month view) |
| 5 | Landing sample flow | ✅ done | `m8-prod-landing-sample-loaded.png` + `m8-prod-sample-analysis-card.png` |
| 6 | Real registration confirmation | 🔶 user | Screenshot from your own registration (e.g. vhackusm.com confirm email) |
| 7 | Blunt 2-sentence quote + 1 improved feature | 🔶 user | M7 feedback already produced three improvement stories: Telegram pivot after Meta restriction, plain-text replies after MarkdownV2 failures, fallback reply on processing failure. |

## 4. M8 evidence screenshots (all production, 390×844)

- `gui-test-screenshots/m8-prod-landing-sample-loaded.png` — sample loaded in upload zone
- `gui-test-screenshots/m8-prod-sample-analysis-card.png` — 1-tap analysis result
- `gui-test-screenshots/m8-prod-dashboard-saved-card.png` — Saved triage card
- `gui-test-screenshots/m8-prod-dashboard-timetable-calendar.png` — month calendar + week view

## Final state

- M0–M8 all complete; 146 tests green; lint/typecheck/build green; PRs #1–#20 merged.
- Submission-ready: production URL + demo token `/u/demojudge2026` + 1-tap sample flow.
