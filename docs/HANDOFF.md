# FarmRegs handoff

Branch `feat/back-online`. Nothing is merged, deployed or applied. No live service was called during this work.

## What works

Proven on this Mac against local fakes (Playwright, dev server and production build):

- Regulation map, state pages, county market pages with all regulation sections.
- Signup creates a farm profile; sign-in by email link; dashboard loads.
- Checklist for a pinned market; ticks are saved and survive a reload.
- Fairchild chat answers. With no OpenAI key it says "Fairchild is not available right now".
- Digest email: with no Resend key the button says email is not set up. Signup does not depend on Resend.
- Upgrade page shows 15 USD a month and 99 USD a year from `lib/pricing.ts`. With Stripe test env, checkout opens (fake) Stripe checkout. Without it, the button says "Billing is not switched on yet".
- "What changed" feed at `/changes`, `/api/changes` and `/changes/rss.xml`, with filters and an honest empty state.
- Privacy page at `/privacy`, linked from the landing footer.
- With no env at all: `npm run build` passes, pages show "not set up yet", APIs answer 503 with env names only, crons refuse to run.

Proven by unit tests (vitest): env fallback, cron auth (503, 401, pass), 503 shape, security fixes, Stripe webhook signatures and every event, live-key refusal, pricing, feed queries, RSS, cron mapping.

## What is not proven

- **Nothing has run against the real Supabase project.** The fake proves the app code only. Table shapes, row level security and real data are untested until Clint's new keys are in a preview.
- No real Stripe call, no real OpenAI call, no real email.
- `farm_profiles.id` is assumed to be `uuid` by the new migration.

## Screenshots

`docs/screenshots/`: 01 map, 02 market, 03 Fairchild, 04 signup, 05 checklist, 06 Fairchild unavailable, 07 upgrade with billing on, 08 upgrade with billing off, 09 changes list, 10 changes filtered, 11 changes empty, 12 landing at 390 px, 13 privacy at 390 px. All show fake "Test data:" rows.

## Steps to go live, in order

Each step: **Clint says yes first.** An agent's approval never counts.

1. **Clint says yes first.** Review and open a pull request from `feat/back-online` to `main`.
2. **Clint says yes first.** In the Supabase dashboard (project rbjyvwfsncoohufrcxmi, Project Settings, API Keys), copy the publishable key and create or copy a secret key. The project is shared with CORA OS and BIF: do not rotate or disable anything they still use (see docs/LEGACY_KEYS.md). Rotate nothing that is not needed.
3. **Clint says yes first.** In the Vercel project `farmregs`, set: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CRON_SECRET` (a new long random string), `OPENAI_API_KEY`, `RESEND_API_KEY`, `NEXT_PUBLIC_SITE_URL=https://farmregs.com`, and optionally `NEXT_PUBLIC_CONTACT_EMAIL`.
4. **Clint says yes first.** In Stripe **test mode**: create the product "FarmRegs Pro" with a 15 USD monthly and a 99 USD yearly recurring price, add the webhook endpoint `https://farmregs.com/api/billing/webhook` (events in docs/BILLING.md), turn on the customer portal. Then set `STRIPE_SECRET_KEY` (test), `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_MONTHLY`, `STRIPE_PRICE_ID_YEARLY` in Vercel.
5. **Clint says yes first.** Apply `supabase/migrations/20261215120000_farm_subscriptions.sql` (after checking the two table names are free in the shared project and `farm_profiles.id` is uuid).
6. **Clint says yes first.** Preview deploy. Check: map, a market page, signup and sign-in, checklist tick, Fairchild, `/changes`, a test-card Pro purchase, and one manual cron call with the secret.
7. **Clint says yes first.** Merge and production deploy.
8. Only then think about live Stripe: live product, prices, webhook secret, live key and `STRIPE_ALLOW_LIVE=true`. **Clint says yes first** to each.

## Open decisions

- Price: the plan doc says 19 USD a month; the code uses Clint's 15 a month or 99 a year. Change with `FARMREGS_PRICE_MONTHLY` plus the Stripe price.
- Plan-doc Pro features not built: PDF reports, multi-farm management, unlimited docs (no limit exists today). Listed in docs/BILLING.md, not promised anywhere.
- Lawyer review of the privacy draft; Terms of Service not written (docs/LEGAL-TODO.md).
- Australian change tracking is not built; the landing page says so.
- Other local repos still use the legacy Supabase key names (docs/LEGACY_KEYS.md).
