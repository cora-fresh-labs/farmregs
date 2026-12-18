import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/supabase-server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getOwnFarmProfile } from '@/lib/farm'
import { errorResponse } from '@/lib/http'
import { getStripe, getStripeConfig } from '@/lib/stripe'
import { stripeUnavailable } from '@/lib/billing-http'

// POST -> { url } of the Stripe customer portal, for a signed-in subscriber only.
export async function POST() {
  try {
    const cfg = getStripeConfig()
    if (!cfg.ok) return stripeUnavailable(cfg)

    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const profile = await getOwnFarmProfile(user)
    if (!profile) return NextResponse.json({ error: 'Farm profile not found' }, { status: 404 })

    const { data: sub } = await getSupabaseAdmin()
      .from('farm_subscriptions')
      .select('stripe_customer_id')
      .eq('farm_id', profile.id)
      .maybeSingle()
    if (!sub?.stripe_customer_id) return NextResponse.json({ error: 'no_subscription' }, { status: 404 })

    const stripe = getStripe(cfg.value.secretKey, cfg.value.apiBase)
    const portal = await stripe.billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${cfg.value.siteUrl}/dashboard`,
    })
    return NextResponse.json({ url: portal.url })
  } catch (err) {
    return errorResponse(err, 'billing portal', 'Could not open the billing portal')
  }
}
