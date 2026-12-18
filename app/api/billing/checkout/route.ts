import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/supabase-server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getOwnFarmProfile } from '@/lib/farm'
import { errorResponse } from '@/lib/http'
import { getStripe, getStripeConfig } from '@/lib/stripe'
import { stripeUnavailable } from '@/lib/billing-http'
import { isBillingInterval } from '@/lib/pricing'
import { planForStatus } from '@/lib/billing'

// POST { interval: "monthly" | "yearly" } -> { url } of a Stripe Checkout page.
export async function POST(req: NextRequest) {
  try {
    const cfg = getStripeConfig()
    if (!cfg.ok) return stripeUnavailable(cfg)

    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await req.json().catch(() => ({}))
    const interval = (body as { interval?: unknown })?.interval
    if (!isBillingInterval(interval)) {
      return NextResponse.json({ error: 'interval must be "monthly" or "yearly"' }, { status: 400 })
    }

    const profile = await getOwnFarmProfile(user)
    if (!profile) return NextResponse.json({ error: 'Farm profile not found' }, { status: 404 })

    const { data: existing } = await getSupabaseAdmin()
      .from('farm_subscriptions')
      .select('stripe_customer_id, status')
      .eq('farm_id', profile.id)
      .maybeSingle()
    if (existing && planForStatus(existing.status) === 'pro') {
      return NextResponse.json({ error: 'already_subscribed' }, { status: 409 })
    }

    const { secretKey, apiBase, priceIds, siteUrl } = cfg.value
    const stripe = getStripe(secretKey, apiBase)
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: priceIds[interval], quantity: 1 }],
      success_url: `${siteUrl}/dashboard?billing=success`,
      cancel_url: `${siteUrl}/upgrade?billing=cancelled`,
      client_reference_id: profile.id,
      metadata: { farm_profile_id: profile.id, interval },
      subscription_data: { metadata: { farm_profile_id: profile.id } },
      ...(existing?.stripe_customer_id
        ? { customer: existing.stripe_customer_id }
        : user.email
          ? { customer_email: user.email }
          : {}),
    })

    if (!session.url) return NextResponse.json({ error: 'Checkout is unavailable right now' }, { status: 502 })
    return NextResponse.json({ url: session.url })
  } catch (err) {
    return errorResponse(err, 'billing checkout', 'Could not start checkout')
  }
}
