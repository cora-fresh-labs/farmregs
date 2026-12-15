import { NextResponse } from 'next/server'
import { notConfigured } from '@/lib/http'

/** Response for a Stripe config that is missing or refused. */
export function stripeUnavailable(
  cfg: { reason: 'not_configured'; missing: string[] } | { reason: 'live_key_refused'; missing: [] }
): NextResponse {
  if (cfg.reason === 'live_key_refused') {
    console.error('[farmregs] Refusing a live Stripe key: STRIPE_ALLOW_LIVE is not "true". See docs/BILLING.md.')
    return NextResponse.json({ error: 'stripe_live_refused' }, { status: 503 })
  }
  return notConfigured(cfg.missing)
}
