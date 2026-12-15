import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { getSupabaseAdmin } from '@/lib/supabase'
import { errorResponse } from '@/lib/http'
import { getStripe, getStripeWebhookConfig } from '@/lib/stripe'
import { stripeUnavailable } from '@/lib/billing-http'
import { handleStripeEvent } from '@/lib/billing'

// Stripe calls this. The body is trusted only after its signature checks out
// against STRIPE_WEBHOOK_SECRET. Each event id is applied once.
export async function POST(req: NextRequest) {
  const cfg = getStripeWebhookConfig()
  if (!cfg.ok) return stripeUnavailable(cfg)

  const signature = req.headers.get('stripe-signature')
  if (!signature) return NextResponse.json({ error: 'Missing signature' }, { status: 400 })

  const rawBody = await req.text()
  let event: Stripe.Event
  try {
    const stripe = getStripe(cfg.value.secretKey, cfg.value.apiBase)
    event = stripe.webhooks.constructEvent(rawBody, signature, cfg.value.webhookSecret)
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  try {
    const result = await handleStripeEvent(getSupabaseAdmin(), event)
    return NextResponse.json({ received: true, result })
  } catch (err) {
    // A 500 makes Stripe retry later; the event is not recorded as processed.
    return errorResponse(err, `stripe webhook ${event.type}`, 'Webhook handling failed')
  }
}
