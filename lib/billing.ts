import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Stripe webhook handling. Writes only farm_subscriptions,
 * processed_stripe_events and farm_profiles.plan, with the service role.
 */

/** Subscription states that keep Pro switched on. past_due keeps Pro while Stripe retries the card. */
const PRO_STATUSES = new Set(['active', 'trialing', 'past_due'])

export function planForStatus(status: string | null | undefined): 'pro' | 'free' {
  return status && PRO_STATUSES.has(status) ? 'pro' : 'free'
}

export type HandleResult = 'processed' | 'duplicate' | 'ignored'

type SubscriptionRow = {
  farm_id: string
  stripe_customer_id?: string | null
  stripe_subscription_id?: string | null
  status?: string | null
  price_id?: string | null
  current_period_end?: string | null
  cancel_at_period_end?: boolean | null
}

function idOf(v: unknown): string | null {
  if (!v) return null
  if (typeof v === 'string') return v
  if (typeof v === 'object' && v && 'id' in v && typeof (v as { id: unknown }).id === 'string') return (v as { id: string }).id
  return null
}

function isoFromUnix(sec: unknown): string | null {
  return typeof sec === 'number' && Number.isFinite(sec) ? new Date(sec * 1000).toISOString() : null
}

async function farmExists(admin: SupabaseClient, farmId: string | null): Promise<boolean> {
  if (!farmId) return false
  const { data } = await admin.from('farm_profiles').select('id').eq('id', farmId).maybeSingle()
  return !!data
}

async function findFarmId(
  admin: SupabaseClient,
  opts: { metadataFarmId?: string | null; subscriptionId?: string | null; customerId?: string | null }
): Promise<string | null> {
  if (opts.metadataFarmId && (await farmExists(admin, opts.metadataFarmId))) return opts.metadataFarmId
  if (opts.subscriptionId) {
    const { data } = await admin
      .from('farm_subscriptions')
      .select('farm_id')
      .eq('stripe_subscription_id', opts.subscriptionId)
      .maybeSingle()
    if (data?.farm_id) return data.farm_id as string
  }
  if (opts.customerId) {
    const { data } = await admin
      .from('farm_subscriptions')
      .select('farm_id')
      .eq('stripe_customer_id', opts.customerId)
      .limit(1)
      .maybeSingle()
    if (data?.farm_id) return data.farm_id as string
  }
  return null
}

async function saveSubscription(admin: SupabaseClient, row: SubscriptionRow, plan?: 'pro' | 'free') {
  const clean = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined))
  const { error } = await admin
    .from('farm_subscriptions')
    .upsert({ ...clean, updated_at: new Date().toISOString() }, { onConflict: 'farm_id' })
  if (error) throw new Error(`farm_subscriptions upsert failed: ${error.message}`)
  if (plan) {
    const { error: pErr } = await admin.from('farm_profiles').update({ plan }).eq('id', row.farm_id)
    if (pErr) throw new Error(`farm_profiles plan update failed: ${pErr.message}`)
  }
}

async function onCheckoutCompleted(admin: SupabaseClient, session: Stripe.Checkout.Session): Promise<boolean> {
  if (session.mode !== 'subscription') return false
  const farmId = await findFarmId(admin, {
    metadataFarmId: session.client_reference_id || session.metadata?.farm_profile_id || null,
  })
  if (!farmId) return false
  const paid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required'
  const status = paid ? 'active' : 'incomplete'
  await saveSubscription(
    admin,
    {
      farm_id: farmId,
      stripe_customer_id: idOf(session.customer),
      stripe_subscription_id: idOf(session.subscription),
      status,
    },
    planForStatus(status)
  )
  return true
}

async function onSubscriptionChanged(admin: SupabaseClient, sub: Stripe.Subscription, deleted: boolean): Promise<boolean> {
  const farmId = await findFarmId(admin, {
    metadataFarmId: sub.metadata?.farm_profile_id || null,
    subscriptionId: sub.id,
    customerId: idOf(sub.customer),
  })
  if (!farmId) return false
  const item = sub.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined
  // Newer API versions keep the period end on the item; older ones on the subscription.
  const periodEnd = item?.current_period_end ?? (sub as unknown as { current_period_end?: number }).current_period_end
  const status = deleted ? 'canceled' : sub.status
  await saveSubscription(
    admin,
    {
      farm_id: farmId,
      stripe_customer_id: idOf(sub.customer),
      stripe_subscription_id: sub.id,
      status,
      price_id: item?.price?.id ?? null,
      current_period_end: isoFromUnix(periodEnd),
      cancel_at_period_end: !!sub.cancel_at_period_end,
    },
    planForStatus(status)
  )
  return true
}

async function onPaymentFailed(admin: SupabaseClient, invoice: Stripe.Invoice): Promise<boolean> {
  const legacy = invoice as unknown as { subscription?: unknown }
  const subscriptionId =
    idOf(invoice.parent?.subscription_details?.subscription) ?? idOf(legacy.subscription)
  const farmId = await findFarmId(admin, { subscriptionId, customerId: idOf(invoice.customer) })
  if (!farmId) return false
  // Plan stays as it is: Stripe retries the card and sends subscription.updated
  // or subscription.deleted when the outcome is known.
  await saveSubscription(admin, { farm_id: farmId, status: 'past_due' })
  return true
}

/**
 * Apply one verified Stripe event. Safe to call twice with the same event:
 * the second call is a no-op. An event is recorded only after it was applied,
 * so a failure lets Stripe retry it.
 */
export async function handleStripeEvent(admin: SupabaseClient, event: Stripe.Event): Promise<HandleResult> {
  const { data: seen } = await admin
    .from('processed_stripe_events')
    .select('event_id')
    .eq('event_id', event.id)
    .maybeSingle()
  if (seen) return 'duplicate'

  let applied = false
  switch (event.type) {
    case 'checkout.session.completed':
      applied = await onCheckoutCompleted(admin, event.data.object as Stripe.Checkout.Session)
      break
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      applied = await onSubscriptionChanged(admin, event.data.object as Stripe.Subscription, false)
      break
    case 'customer.subscription.deleted':
      applied = await onSubscriptionChanged(admin, event.data.object as Stripe.Subscription, true)
      break
    case 'invoice.payment_failed':
      applied = await onPaymentFailed(admin, event.data.object as Stripe.Invoice)
      break
    default:
      applied = false
  }

  const { error } = await admin
    .from('processed_stripe_events')
    .insert({ event_id: event.id, type: event.type })
  // 23505: a parallel delivery recorded it first. The writes above are idempotent.
  if (error && error.code !== '23505') throw new Error(`processed_stripe_events insert failed: ${error.message}`)
  return applied ? 'processed' : 'ignored'
}
