# FarmRegs

FarmRegs helps US and Australian farms see which rules apply to them. A farmer picks a state and county market and sees the permit, food safety, cottage food and tax rules on record for it, ticks off a checklist, keeps certificate expiry dates in one place, and can ask Fairchild (an AI helper) compliance questions. A daily check reads the Federal Register for USDA, FDA and EPA notices and lists them at `/changes`.

Next.js 16 (App Router), React 19, Tailwind 4, Supabase (data and sign-in), OpenAI (Fairchild and change summaries), Resend (digest email), Stripe (Pro billing), hosted on Vercel.

## Quick start

```bash
npm ci

# Option 1: no keys at all. Fake Supabase, fake OpenAI and fake Stripe on 127.0.0.1.
npm run dev:local          # http://127.0.0.1:3417, every fake row starts "Test data:"

# Option 2: real services
cp .env.example .env.local # then fill in the values (never commit it)
npm run dev
```

`npm run dev:local` refuses to start if any real `.env` file is in the folder, so local tests can never pick up live keys. To try it signed in: submit the signup form, then open `http://127.0.0.1:54417/__test/magic-link?email=<your test email>` and follow the `url` it returns.

With no env at all, `npm run build` still passes and every page shows an honest "not set up yet" state. API routes answer `503 { "error": "not_configured", "missing": [names] }`.

## Environment

Full list with comments: `.env.example`. Names only here.

| Name | What for | Without it |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Data pages show "not set up yet" |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser key (`sb_publishable_`) | Sign-in is off |
| `SUPABASE_SECRET_KEY` | Server key (`sb_secret_`) | API routes answer 503 |
| `CRON_SECRET` | Auth for `/api/cron/*` | Crons answer 503 and do nothing |
| `OPENAI_API_KEY` | Fairchild and change summaries | Fairchild says it is not available; crons answer 503 |
| `RESEND_API_KEY` | Digest email | The digest button says email is not set up |
| `RESEND_FROM_EMAIL` | Optional sender | A default sender is used |
| `NEXT_PUBLIC_SITE_URL` | Links in emails, billing redirects, RSS | Billing stays off |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_MONTHLY`, `STRIPE_PRICE_ID_YEARLY` | Pro billing | Upgrade button says "Billing is not switched on yet" |
| `STRIPE_ALLOW_LIVE` | Allows a live Stripe key | Live keys are refused (leave unset) |
| `FARMREGS_PRICE_MONTHLY`, `FARMREGS_PRICE_YEARLY` | Optional display price override | Defaults: 15 and 99 USD |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Contact on the privacy page | Contact section hidden |

Legacy Supabase names (`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) are still read as a fallback with a warning. See [docs/LEGACY_KEYS.md](docs/LEGACY_KEYS.md).

Local-test-only names (`OPENAI_BASE_URL`, `STRIPE_API_BASE`, `FEDERAL_REGISTER_API_BASE`) point at the fakes in `scripts/`. `npm run dev:local` sets them for you.

## Tests

```bash
npm run lint
npm test                          # vitest unit tests (tests/unit)
npx playwright install chromium   # once
npm run test:e2e                  # Playwright against npm run dev:local (tests/e2e)
npm run test:e2e:unconfigured     # same fakes with OpenAI, Resend and Stripe unset (tests/e2e-unconfigured)

# The same suites against a production build:
npm run build:local
E2E_SERVER_CMD="npm run start:local" npx playwright test
E2E_SERVER_CMD="node scripts/dev-local.mjs --start --no-openai --no-stripe" npx playwright test -c playwright.unconfigured.config.ts
npm run build                     # rebuild without the fake env afterwards
```

Playwright blocks every request that is not to 127.0.0.1, and fails the test if the app tries one. Screenshots go to `docs/screenshots/`.

The fakes prove the app code. They do not prove the app against the real Supabase project.

## Project map

```
app/                 pages and API routes (App Router)
  page.tsx           landing page (server wrapper for components/Landing.tsx)
  regulations/       map, state and county market pages
  dashboard/         farm dashboard: checklist, documents, alerts, Fairchild
  changes/           "what changed" feed and changes/rss.xml
  upgrade/           FarmRegs Pro page
  privacy/           privacy policy (draft, see docs/LEGAL-TODO.md)
  api/               JSON routes, billing, crons
components/          shared UI (Header, USMap, ChatWidget, Landing, ...)
lib/                 env, Supabase clients, pricing, Stripe, billing, changes, cron sync
scripts/             dev:local runner and the fake Supabase, OpenAI and Stripe servers (never bundled)
supabase/migrations/ migration files (not applied; see docs/BILLING.md)
tests/unit/          vitest
tests/e2e*/          Playwright
docs/                architecture, security notes, billing, handoff, progress
```

## Crons

Defined in `vercel.json`. Vercel calls them with `Authorization: Bearer <CRON_SECRET>`.

| Route | When (UTC) | Reads | Writes |
|---|---|---|---|
| `/api/cron/usda-sync` | daily 06:00 | Federal Register, USDA | `fr_regulation_updates`; alerts for US farms on critical or warning changes |
| `/api/cron/fda-sync` | daily 07:00 | Federal Register, FDA | `fr_regulation_updates` |
| `/api/cron/epa-sync` | daily 08:00 | Federal Register, EPA | `fr_regulation_updates` |
| `/api/cron/state-sync` | Mondays 09:00 | Federal Register, documents that name a state | `fr_regulation_updates`; alerts for farms in that state |

All four share `lib/federal-register-sync.ts`: they skip documents already stored, store the Federal Register's effective date, and label summaries as AI-written.

## Billing

FarmRegs Pro is 15 USD a month or 99 USD a year (`lib/pricing.ts`). Pro unlocks full Fairchild drafts; everything else is free. Stripe runs in test mode until Clint decides otherwise. Details, routes, webhook events and setup steps: [docs/BILLING.md](docs/BILLING.md).

## Docs

- [docs/HANDOFF.md](docs/HANDOFF.md): what works and the steps to go live
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): routes, tables and auth checks
- [docs/BILLING.md](docs/BILLING.md): pricing, Stripe, webhook, migration
- [docs/LEGACY_KEYS.md](docs/LEGACY_KEYS.md): moving to the new Supabase key names
- [docs/SECURITY-NOTES.md](docs/SECURITY-NOTES.md): findings and fixes
- [docs/LEGAL-TODO.md](docs/LEGAL-TODO.md): privacy draft and missing terms
- [docs/PROGRESS.md](docs/PROGRESS.md): what was done, phase by phase
