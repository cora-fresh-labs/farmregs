import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { spawn, type ChildProcess } from 'node:child_process'
import Stripe from 'stripe'
import { NextRequest } from 'next/server'
import { clearEnv } from './helpers'

// Route modules import this; tests decide who is signed in.
const session = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }))
vi.mock('@/lib/supabase-server', () => ({
  getSessionUser: async () => session.user,
  createSupabaseServer: async () => {
    throw new Error('not used in these tests')
  },
}))

import { POST as webhookPOST } from '@/app/api/billing/webhook/route'
import { POST as checkoutPOST } from '@/app/api/billing/checkout/route'
import { POST as portalPOST } from '@/app/api/billing/portal/route'
import { getStripe, getStripeConfig, isLiveKeyRefused } from '@/lib/stripe'
import { getDisplayPrices } from '@/lib/pricing'

// A private copy of the fake Supabase for this file, on its own port.
const PORT = 54427
const BASE = `http://127.0.0.1:${PORT}`
const WHSEC = 'whsec_unit_test_fake'
const SK = 'sk_test_unit_fake_not_a_real_key'
const FARM = '99999999-0000-4000-8000-000000000001'
const OWNER = { id: 'aaaaaaaa-1111-4111-8111-000000000001', email: 'test-owner@example.com' }

let child: ChildProcess

async function waitHealthy() {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${BASE}/__test/health`, { signal: AbortSignal.timeout(500) })
      if (r.ok) return
    } catch {
      // not up yet
    }
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('fake supabase did not start')
}

beforeAll(async () => {
  child = spawn(process.execPath, ['scripts/fake-supabase/server.mjs'], {
    env: { ...process.env, FAKE_SUPABASE_PORT: String(PORT) },
    stdio: 'ignore',
  })
  await waitHealthy()
}, 15000)

afterAll(() => {
  child?.kill('SIGTERM')
})

async function rows(table: string) {
  return (await (await fetch(`${BASE}/__test/rows/${table}`)).json()) as Record<string, unknown>[]
}
async function insert(table: string, row: Record<string, unknown>) {
  await fetch(`${BASE}/__test/rows/${table}`, { method: 'POST', body: JSON.stringify(row), headers: { 'content-type': 'application/json' } })
}
async function farm() {
  return (await rows('farm_profiles')).find(r => r.id === FARM)!
}

function stripeEnv() {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_local_test')
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://127.0.0.1:3417')
  vi.stubEnv('STRIPE_SECRET_KEY', SK)
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', WHSEC)
  vi.stubEnv('STRIPE_PRICE_ID_MONTHLY', 'price_test_monthly')
  vi.stubEnv('STRIPE_PRICE_ID_YEARLY', 'price_test_yearly')
}

beforeEach(async () => {
  clearEnv()
  stripeEnv()
  session.user = null
  await fetch(`${BASE}/__test/reset`, { method: 'POST' })
  await insert('farm_profiles', {
    id: FARM,
    user_id: OWNER.id,
    email: OWNER.email,
    farm_name: 'Test data: billing farm',
    state: 'California',
    farm_type: ['specialty_crop'],
    plan: 'free',
  })
})

let seq = 0
function event(type: string, object: Record<string, unknown>, id = `evt_test_${++seq}`) {
  return { id, object: 'event', type, api_version: '2026-11-18', created: 1797000000, data: { object }, livemode: false }
}

function signedRequest(payload: string, secret = WHSEC) {
  const header = Stripe.webhooks.generateTestHeaderString({ payload, secret })
  return new NextRequest('http://127.0.0.1:3417/api/billing/webhook', {
    method: 'POST',
    body: payload,
    headers: { 'stripe-signature': header, 'content-type': 'application/json' },
  })
}

async function deliver(evt: ReturnType<typeof event>) {
  const res = await webhookPOST(signedRequest(JSON.stringify(evt)))
  return { status: res.status, body: await res.json() }
}

const completed = (id?: string) =>
  event(
    'checkout.session.completed',
    {
      id: 'cs_test_1',
      object: 'checkout.session',
      mode: 'subscription',
      payment_status: 'paid',
      client_reference_id: FARM,
      metadata: { farm_profile_id: FARM },
      customer: 'cus_test_1',
      subscription: 'sub_test_1',
    },
    id
  )

const subscription = (status: string, extra: Record<string, unknown> = {}) => ({
  id: 'sub_test_1',
  object: 'subscription',
  status,
  customer: 'cus_test_1',
  cancel_at_period_end: false,
  metadata: { farm_profile_id: FARM },
  items: { object: 'list', data: [{ id: 'si_test_1', price: { id: 'price_test_yearly' }, current_period_end: 1800000000 }] },
  ...extra,
})

describe('webhook signature', () => {
  it('accepts a correctly signed event', async () => {
    const r = await deliver(completed())
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ received: true, result: 'processed' })
  })

  it('rejects a wrong signature and changes nothing', async () => {
    const res = await webhookPOST(signedRequest(JSON.stringify(completed()), 'whsec_some_other_secret'))
    expect(res.status).toBe(400)
    expect((await farm()).plan).toBe('free')
    expect(await rows('processed_stripe_events')).toEqual([])
  })

  it('rejects an unsigned body', async () => {
    const res = await webhookPOST(
      new NextRequest('http://127.0.0.1:3417/api/billing/webhook', { method: 'POST', body: JSON.stringify(completed()) })
    )
    expect(res.status).toBe(400)
    expect((await farm()).plan).toBe('free')
  })

  it('rejects a body changed after signing', async () => {
    const payload = JSON.stringify(completed())
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: WHSEC })
    const res = await webhookPOST(
      new NextRequest('http://127.0.0.1:3417/api/billing/webhook', {
        method: 'POST',
        body: payload.replace('"paid"', '"unpaid"'),
        headers: { 'stripe-signature': header },
      })
    )
    expect(res.status).toBe(400)
  })

  it('returns 503 not_configured when the webhook secret is missing', async () => {
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', '')
    const res = await webhookPOST(signedRequest(JSON.stringify(completed())))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'not_configured', missing: ['STRIPE_WEBHOOK_SECRET'] })
  })
})

describe('webhook events', () => {
  it('checkout.session.completed switches the farm to pro and stores the ids', async () => {
    await deliver(completed())
    expect((await farm()).plan).toBe('pro')
    const [sub] = await rows('farm_subscriptions')
    expect(sub).toMatchObject({ farm_id: FARM, stripe_customer_id: 'cus_test_1', stripe_subscription_id: 'sub_test_1', status: 'active' })
  })

  it('customer.subscription.updated stores status, price, period end and cancel flag', async () => {
    await deliver(completed())
    await deliver(event('customer.subscription.updated', subscription('active', { cancel_at_period_end: true })))
    const [sub] = await rows('farm_subscriptions')
    expect(sub).toMatchObject({
      status: 'active',
      price_id: 'price_test_yearly',
      current_period_end: new Date(1800000000 * 1000).toISOString(),
      cancel_at_period_end: true,
    })
    expect((await farm()).plan).toBe('pro')
  })

  it('customer.subscription.updated to unpaid switches the farm back to free', async () => {
    await deliver(completed())
    await deliver(event('customer.subscription.updated', subscription('unpaid')))
    expect((await farm()).plan).toBe('free')
  })

  it('customer.subscription.deleted switches the farm to free', async () => {
    await deliver(completed())
    await deliver(event('customer.subscription.deleted', subscription('canceled')))
    expect((await farm()).plan).toBe('free')
    expect((await rows('farm_subscriptions'))[0]).toMatchObject({ status: 'canceled' })
  })

  it('invoice.payment_failed marks the subscription past_due and keeps Pro while Stripe retries', async () => {
    await deliver(completed())
    await deliver(
      event('invoice.payment_failed', {
        id: 'in_test_1',
        object: 'invoice',
        customer: 'cus_test_1',
        parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_test_1' } },
      })
    )
    expect((await rows('farm_subscriptions'))[0]).toMatchObject({ status: 'past_due' })
    expect((await farm()).plan).toBe('pro')
  })

  it('a duplicate event id is a no-op', async () => {
    const evt = completed('evt_test_duplicate')
    expect((await deliver(evt)).body.result).toBe('processed')
    // Change the farm by hand; replaying the same event must not touch it.
    await fetch(`${BASE}/rest/v1/farm_profiles?id=eq.${FARM}`, {
      method: 'PATCH',
      body: JSON.stringify({ plan: 'free' }),
      headers: { apikey: 'sb_secret_local_test', authorization: 'Bearer sb_secret_local_test', 'content-type': 'application/json' },
    })
    const again = await deliver(evt)
    expect(again).toMatchObject({ status: 200, body: { result: 'duplicate' } })
    expect((await farm()).plan).toBe('free')
    expect((await rows('processed_stripe_events')).filter(e => e.event_id === 'evt_test_duplicate')).toHaveLength(1)
  })

  it('an event for an unknown farm is recorded and ignored', async () => {
    const evt = completed()
    ;(evt.data.object as Record<string, unknown>).client_reference_id = '99999999-0000-4000-8000-00000000dead'
    ;(evt.data.object as Record<string, unknown>).metadata = {}
    expect((await deliver(evt)).body.result).toBe('ignored')
    expect((await farm()).plan).toBe('free')
  })
})

describe('checkout and portal', () => {
  it('checkout without sign-in gets 401', async () => {
    const res = await checkoutPOST(
      new NextRequest('http://127.0.0.1:3417/api/billing/checkout', { method: 'POST', body: JSON.stringify({ interval: 'monthly' }) })
    )
    expect(res.status).toBe(401)
  })

  it('checkout with missing Stripe env gets 503 not_configured with names only', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '')
    vi.stubEnv('STRIPE_PRICE_ID_YEARLY', '')
    session.user = OWNER
    const res = await checkoutPOST(
      new NextRequest('http://127.0.0.1:3417/api/billing/checkout', { method: 'POST', body: JSON.stringify({ interval: 'monthly' }) })
    )
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'not_configured', missing: ['STRIPE_SECRET_KEY', 'STRIPE_PRICE_ID_YEARLY'] })
  })

  it('checkout rejects an unknown interval', async () => {
    session.user = OWNER
    const res = await checkoutPOST(
      new NextRequest('http://127.0.0.1:3417/api/billing/checkout', { method: 'POST', body: JSON.stringify({ interval: 'weekly' }) })
    )
    expect(res.status).toBe(400)
  })

  it('signed-in checkout creates a subscription session for the own farm (Stripe client mocked)', async () => {
    session.user = OWNER
    const cfg = getStripeConfig()
    if (!cfg.ok) throw new Error('config should be ok')
    const stripe = getStripe(cfg.value.secretKey, cfg.value.apiBase)
    const create = vi
      .spyOn(stripe.checkout.sessions, 'create')
      .mockResolvedValue({ id: 'cs_test_mock', url: 'https://checkout.example.test/cs_test_mock' } as never)
    const res = await checkoutPOST(
      new NextRequest('http://127.0.0.1:3417/api/billing/checkout', { method: 'POST', body: JSON.stringify({ interval: 'yearly' }) })
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ url: 'https://checkout.example.test/cs_test_mock' })
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0][0]).toMatchObject({
      mode: 'subscription',
      line_items: [{ price: 'price_test_yearly', quantity: 1 }],
      client_reference_id: FARM,
      metadata: { farm_profile_id: FARM },
      subscription_data: { metadata: { farm_profile_id: FARM } },
      success_url: 'http://127.0.0.1:3417/dashboard?billing=success',
      cancel_url: 'http://127.0.0.1:3417/upgrade?billing=cancelled',
      customer_email: OWNER.email,
    })
  })

  it('portal without a subscription gets 404, and without sign-in 401', async () => {
    expect((await portalPOST()).status).toBe(401)
    session.user = OWNER
    expect((await portalPOST()).status).toBe(404)
  })
})

describe('live key safety', () => {
  it('refuses sk_live_ unless STRIPE_ALLOW_LIVE is exactly "true"', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_placeholder_not_real')
    expect(getStripeConfig()).toEqual({ ok: false, reason: 'live_key_refused', missing: [] })
    session.user = OWNER
    const res = await checkoutPOST(
      new NextRequest('http://127.0.0.1:3417/api/billing/checkout', { method: 'POST', body: JSON.stringify({ interval: 'monthly' }) })
    )
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'stripe_live_refused' })
    const hook = await webhookPOST(signedRequest(JSON.stringify(completed())))
    expect(hook.status).toBe(503)

    for (const v of ['TRUE', 'yes', '1', ' true']) {
      expect(isLiveKeyRefused('sk_live_placeholder_not_real', { STRIPE_ALLOW_LIVE: v })).toBe(true)
    }
    expect(isLiveKeyRefused('sk_live_placeholder_not_real', { STRIPE_ALLOW_LIVE: 'true' })).toBe(false)
    expect(isLiveKeyRefused('rk_live_placeholder_not_real', {})).toBe(true)
    expect(isLiveKeyRefused(SK, {})).toBe(false)
  })

  it('never points a non-test key at a custom API base', () => {
    const cfg = getStripeConfig({
      STRIPE_SECRET_KEY: 'sk_live_placeholder_not_real',
      STRIPE_ALLOW_LIVE: 'true',
      STRIPE_WEBHOOK_SECRET: WHSEC,
      STRIPE_PRICE_ID_MONTHLY: 'p1',
      STRIPE_PRICE_ID_YEARLY: 'p2',
      NEXT_PUBLIC_SITE_URL: 'https://farmregs.com',
      STRIPE_API_BASE: 'http://127.0.0.1:54419',
    })
    expect(cfg.ok && cfg.value.apiBase).toBe(null)
    const remote = getStripeConfig({
      STRIPE_SECRET_KEY: SK,
      STRIPE_WEBHOOK_SECRET: WHSEC,
      STRIPE_PRICE_ID_MONTHLY: 'p1',
      STRIPE_PRICE_ID_YEARLY: 'p2',
      NEXT_PUBLIC_SITE_URL: 'https://farmregs.com',
      STRIPE_API_BASE: 'https://evil.example',
    })
    expect(remote.ok && remote.value.apiBase).toBe(null)
  })
})

describe('pricing config', () => {
  it('defaults to 15 a month and 99 a year with the saving computed', () => {
    const p = getDisplayPrices({})
    expect(p).toMatchObject({ productName: 'FarmRegs Pro', currency: 'USD', monthly: 15, yearly: 99, yearlySaving: 81, yearlySavingPercent: 45 })
    expect(p.monthlyLabel).toBe('$15 a month')
    expect(p.yearlyLabel).toBe('$99 a year')
  })

  it('takes display overrides from env and ignores junk', () => {
    expect(getDisplayPrices({ FARMREGS_PRICE_MONTHLY: '19', FARMREGS_PRICE_YEARLY: '190' })).toMatchObject({ monthly: 19, yearly: 190, yearlySaving: 38 })
    expect(getDisplayPrices({ FARMREGS_PRICE_MONTHLY: 'abc', FARMREGS_PRICE_YEARLY: '-5' })).toMatchObject({ monthly: 15, yearly: 99 })
  })
})
