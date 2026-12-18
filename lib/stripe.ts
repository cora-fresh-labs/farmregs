import Stripe from 'stripe'
import { PRICING, type BillingInterval } from '@/lib/pricing'
import { getSiteUrl } from '@/lib/env'

type Env = Record<string, string | undefined>

export type StripeConfig = {
  secretKey: string
  webhookSecret: string
  priceIds: Record<BillingInterval, string>
  siteUrl: string
  /** Local fake only (127.0.0.1 or localhost), and only with a test-mode key. */
  apiBase: URL | null
}

export type StripeConfigResult =
  | { ok: true; value: StripeConfig }
  | { ok: false; reason: 'not_configured'; missing: string[] }
  | { ok: false; reason: 'live_key_refused'; missing: [] }

function val(env: Env, name: string): string {
  return (env[name] ?? '').trim()
}

/**
 * A live secret key (sk_live_ or rk_live_) is refused unless STRIPE_ALLOW_LIVE
 * is exactly "true". Clint sets that only after his own typed yes.
 */
export function isLiveKeyRefused(secretKey: string, env: Env = process.env): boolean {
  const live = /^(sk|rk)_live_/.test(secretKey)
  return live && env.STRIPE_ALLOW_LIVE !== 'true'
}

function localApiBase(env: Env, secretKey: string): URL | null {
  const raw = val(env, 'STRIPE_API_BASE')
  if (!raw) return null
  try {
    const u = new URL(raw)
    const local = u.hostname === '127.0.0.1' || u.hostname === 'localhost'
    // Never send a live key anywhere but Stripe.
    if (!local || !secretKey.startsWith('sk_test_')) return null
    return u
  } catch {
    return null
  }
}

/** Everything checkout needs. The webhook needs less: see getStripeWebhookConfig. */
export function getStripeConfig(env: Env = process.env): StripeConfigResult {
  const names = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', PRICING.priceIdEnv.monthly, PRICING.priceIdEnv.yearly]
  const missing = names.filter(n => !val(env, n))
  const site = getSiteUrl(env)
  if (!site) missing.push('NEXT_PUBLIC_SITE_URL')
  if (missing.length) return { ok: false, reason: 'not_configured', missing }
  const secretKey = val(env, 'STRIPE_SECRET_KEY')
  if (isLiveKeyRefused(secretKey, env)) return { ok: false, reason: 'live_key_refused', missing: [] }
  return {
    ok: true,
    value: {
      secretKey,
      webhookSecret: val(env, 'STRIPE_WEBHOOK_SECRET'),
      priceIds: {
        monthly: val(env, PRICING.priceIdEnv.monthly),
        yearly: val(env, PRICING.priceIdEnv.yearly),
      },
      siteUrl: site ?? '',
      apiBase: localApiBase(env, secretKey),
    },
  }
}

export type StripeWebhookConfigResult =
  | { ok: true; value: { secretKey: string; webhookSecret: string; apiBase: URL | null } }
  | { ok: false; reason: 'not_configured'; missing: string[] }
  | { ok: false; reason: 'live_key_refused'; missing: [] }

export function getStripeWebhookConfig(env: Env = process.env): StripeWebhookConfigResult {
  const missing = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'].filter(n => !val(env, n))
  if (missing.length) return { ok: false, reason: 'not_configured', missing }
  const secretKey = val(env, 'STRIPE_SECRET_KEY')
  if (isLiveKeyRefused(secretKey, env)) return { ok: false, reason: 'live_key_refused', missing: [] }
  return {
    ok: true,
    value: { secretKey, webhookSecret: val(env, 'STRIPE_WEBHOOK_SECRET'), apiBase: localApiBase(env, secretKey) },
  }
}

/** True when the upgrade page may show working checkout buttons. */
export function isBillingEnabled(env: Env = process.env): boolean {
  return getStripeConfig(env).ok
}

let cached: { key: string; client: Stripe } | null = null

/** Lazy Stripe client. Creating it makes no network call. */
export function getStripe(secretKey: string, apiBase: URL | null): Stripe {
  const cacheKey = `${secretKey}|${apiBase?.href ?? ''}`
  if (cached && cached.key === cacheKey) return cached.client
  const client = new Stripe(secretKey, {
    maxNetworkRetries: 1,
    timeout: 15000,
    appInfo: { name: 'FarmRegs' },
    ...(apiBase
      ? {
          host: apiBase.hostname,
          port: apiBase.port || (apiBase.protocol === 'https:' ? 443 : 80),
          protocol: apiBase.protocol === 'https:' ? 'https' : 'http',
        }
      : {}),
  })
  cached = { key: cacheKey, client }
  return client
}
