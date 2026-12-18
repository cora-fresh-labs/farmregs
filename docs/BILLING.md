# Billing: FarmRegs Pro

Status: built and tested against a mocked Stripe client and a local fake. **No Stripe account has been called.** Nothing is switched on until the env names below are set.

## Price

All numbers live in `lib/pricing.ts`. Nothing else in the app types a price.

| Setting | Value | Where |
|---|---|---|
| Product name | FarmRegs Pro | `PRICING.productName` |
| Monthly | 15 USD | `PRICING.monthly`, display override `FARMREGS_PRICE_MONTHLY` |
| Yearly | 99 USD | `PRICING.yearly`, display override `FARMREGS_PRICE_YEARLY` |
| Trial | 0 days | `PRICING.trialDays` |
| Yearly saving | computed: 12 x monthly minus yearly (81 USD, 45%) | `getDisplayPrices()` |

The display amounts are labels only. **Stripe's price ids decide what a farmer is charged.** If you change a price in Stripe, change the env override or `lib/pricing.ts` too.

Plan doc conflict: the plan doc says "FarmRegs Pro ($19/month)". Clint's newer numbers (15 a month, 99 a year) are the defaults here. To show 19 without a code change, set `FARMREGS_PRICE_MONTHLY=19` and point `STRIPE_PRICE_ID_MONTHLY` at a 19 USD price.

Why-this-price line on the upgrade page uses only the sourced comparables from the plan doc: Forrager 97 USD a year, GAP APP from 59 USD a month.

## What Pro unlocks today

One thing, enforced on the server in `app/api/chat/route.ts`:

- When a farmer asks Fairchild to draft, write, generate, pre-fill or "create a checklist for" something (`isGenerationRequest` in `lib/fairchild.ts`), a free account gets the first 3 lines only. The rest of the draft never leaves the server. A Pro account (`farm_profiles.plan = 'pro'`) gets the whole draft.

Everything else is free: map, market pages, checklist, document vault, alerts, Fairchild questions.

## Planned, not built

These are in the plan doc or were on the old upgrade page, but are not in the code. The upgrade page does not promise them.

- PDF compliance reports
- Multi-farm management
- Unlimited documents (there is no document limit today, so there is nothing to unlock)
- Priority change notifications

## Env names

| Name | Needed by | Notes |
|---|---|---|
| `STRIPE_SECRET_KEY` | checkout, portal, webhook | Test key first (`sk_test_`). |
| `STRIPE_WEBHOOK_SECRET` | webhook (and checkout config check) | From the webhook endpoint in the Stripe dashboard (`whsec_`). |
| `STRIPE_PRICE_ID_MONTHLY` | checkout | Recurring monthly price id (`price_`). |
| `STRIPE_PRICE_ID_YEARLY` | checkout | Recurring yearly price id (`price_`). |
| `NEXT_PUBLIC_SITE_URL` | checkout, portal | Success, cancel and return URLs. |
| `STRIPE_ALLOW_LIVE` | all | Leave unset. See "Live keys". |
| `FARMREGS_PRICE_MONTHLY`, `FARMREGS_PRICE_YEARLY` | upgrade page, Fairchild upgrade note | Optional display overrides. |
| `STRIPE_API_BASE` | local tests only | Points at `scripts/fake-stripe`. Ignored unless the host is 127.0.0.1 or localhost and the key is `sk_test_`. |

If any of the first four, or `NEXT_PUBLIC_SITE_URL`, is missing, every billing route answers `503 { "error": "not_configured", "missing": [...] }` and the upgrade page button says "Billing is not switched on yet".

## Live keys

A secret key starting `sk_live_` (or a restricted `rk_live_` key) is refused unless `STRIPE_ALLOW_LIVE` is exactly `true`. The routes answer `503 { "error": "stripe_live_refused" }`.

**Clint sets `STRIPE_ALLOW_LIVE=true` only after his own typed yes in chat.** An agent's approval never counts.

## Routes

| Route | Who | What |
|---|---|---|
| `POST /api/billing/checkout` | signed-in farmer | Body `{ "interval": "monthly" \| "yearly" }`. Creates a Checkout Session in subscription mode with the env price id. `client_reference_id` and `metadata.farm_profile_id` are the farm profile id. Returns `{ url }`. 401 signed out, 404 no farm profile, 409 already Pro. |
| `POST /api/billing/portal` | signed-in subscriber | Returns `{ url }` of the Stripe customer portal. 404 if the farm has no Stripe customer yet. Linked from the dashboard as "Manage billing" for Pro farms. |
| `POST /api/billing/webhook` | Stripe | Reads the raw body and checks the `stripe-signature` header with `STRIPE_WEBHOOK_SECRET`. Unsigned or wrongly signed bodies get 400 and change nothing. |

Webhook events handled:

| Event | Effect |
|---|---|
| `checkout.session.completed` | Stores customer and subscription ids. Paid session: status `active`, `farm_profiles.plan = 'pro'`. |
| `customer.subscription.created`, `customer.subscription.updated` | Stores status, price id, period end and cancel-at-period-end. Plan is `pro` for `active`, `trialing` and `past_due`, otherwise `free`. |
| `customer.subscription.deleted` | Status `canceled`, plan `free`. |
| `invoice.payment_failed` | Status `past_due`. Plan unchanged while Stripe retries the card; the later subscription event settles it. |

Each event id is stored in `processed_stripe_events` after it is applied. A repeat delivery of the same id is a no-op. If applying fails, the route answers 500 and the id is not stored, so Stripe retries.

Decision: `past_due` keeps Pro during Stripe's retry window so one failed card charge does not cut a farmer off mid-season. When Stripe gives up, the subscription becomes `canceled` or `unpaid` and the farm goes back to free.

## Database

Migration file (in the repo, **not applied**): `supabase/migrations/20261215120000_farm_subscriptions.sql`

- `farm_subscriptions`: one row per farm (`farm_id` primary key, references `farm_profiles.id`), with `stripe_customer_id`, `stripe_subscription_id`, `status`, `price_id`, `current_period_end`, `cancel_at_period_end`, `updated_at`.
- `processed_stripe_events`: `event_id` primary key, `type`, `processed_at`.
- Row level security on for both. A signed-in owner can select their own farm's subscription row. No insert, update or delete policies: only the service role (the webhook) writes.
- It assumes `farm_profiles.id` is `uuid` and `farm_profiles.user_id` is the auth user id. Check that in the Supabase table editor before applying.
- `farm_profiles.plan` already exists; the webhook writes `'pro'` or `'free'` into it.

## Steps for Clint (each one: Clint says yes first)

1. **Clint says yes first.** In the Stripe dashboard, switch to **Test mode**. Create a product "FarmRegs Pro" with two recurring prices: 15 USD monthly and 99 USD yearly. Copy the two price ids (`price_...`).
2. **Clint says yes first.** In Stripe Test mode, Developers, Webhooks: add the endpoint `https://farmregs.com/api/billing/webhook` (or the preview URL) with the events listed above. Copy its signing secret (`whsec_...`).
3. **Clint says yes first.** In Stripe, Settings, Billing, Customer portal: turn the portal on so "Manage billing" works.
4. **Clint says yes first.** Apply `supabase/migrations/20261215120000_farm_subscriptions.sql` to the Supabase project (it is shared with CORA OS and BIF, so check the two table names are free first).
5. **Clint says yes first.** In Vercel project settings, add `STRIPE_SECRET_KEY` (test key), `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_MONTHLY`, `STRIPE_PRICE_ID_YEARLY`. Do not add `STRIPE_ALLOW_LIVE`.
6. **Clint says yes first.** Preview deploy, then buy Pro with Stripe's test card and check the dashboard shows "Manage billing".
7. Live mode is a separate decision, later: live product and prices, live webhook secret, live key, and `STRIPE_ALLOW_LIVE=true`. **Clint says yes first** to each.

## How it is tested

- `tests/unit/billing.test.ts` (vitest): signature good, wrong, missing and tampered; each event type's effect on `farm_subscriptions` and `farm_profiles.plan`; duplicate event id is a no-op; checkout 401 signed out, 503 with missing env, 400 bad interval, correct session parameters (Stripe client mocked with `vi.spyOn`); portal 401 and 404; live key refused unless `STRIPE_ALLOW_LIVE` is exactly `true`; custom API base never used with a non-test key; pricing defaults and overrides. Webhook payloads are signed with Stripe's own `stripe.webhooks.generateTestHeaderString`.
- Playwright: `tests/e2e/core-flows.spec.ts` (f) signs in, checks the prices on `/upgrade` come from config, clicks "Pay $15 a month" and lands on the fake Stripe checkout page. `tests/e2e-unconfigured/unconfigured.spec.ts` checks "Billing is not switched on yet" and the 503 shape.
- Screenshots: `docs/screenshots/07-upgrade-billing-on.png`, `docs/screenshots/08-upgrade-billing-off.png`.
