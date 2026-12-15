/**
 * The single source of truth for what FarmRegs Pro costs and what it includes.
 *
 * These amounts are for display. Stripe's price ids (STRIPE_PRICE_ID_MONTHLY,
 * STRIPE_PRICE_ID_YEARLY) decide the real charge, so keep the Stripe prices
 * and these numbers in step. FARMREGS_PRICE_MONTHLY and FARMREGS_PRICE_YEARLY
 * override the display amounts without a code change.
 */

export type BillingInterval = 'monthly' | 'yearly'

export const PRICING = {
  productName: 'FarmRegs Pro',
  currency: 'USD',
  monthly: 15,
  yearly: 99,
  trialDays: 0,
  priceIdEnv: {
    monthly: 'STRIPE_PRICE_ID_MONTHLY',
    yearly: 'STRIPE_PRICE_ID_YEARLY',
  },
  displayOverrideEnv: {
    monthly: 'FARMREGS_PRICE_MONTHLY',
    yearly: 'FARMREGS_PRICE_YEARLY',
  },
} as const

/** What Pro unlocks today. Each line must match a check in the code (see lib/fairchild.ts). */
export const PRO_ADDS = [
  'Fairchild writes the full draft when you ask it to draft, write, generate or pre-fill something, such as a food safety plan or a permit renewal. On the free plan you see the first 3 lines.',
] as const

export const PRO_FEATURES = [...PRO_ADDS, 'Everything in the free plan.'] as const

/** What the free plan includes today. */
export const FREE_FEATURES = [
  'Regulation map, state and county market pages',
  'A compliance checklist for your pinned market, saved as you tick it',
  'Document vault with expiry dates',
  'Alerts for regulations that match your farm',
  'Fairchild answers your compliance questions',
] as const

/** Sourced comparables only (FarmRegs plan doc). Do not add prices that cannot be sourced. */
export const WHY_THIS_PRICE =
  'For comparison, Forrager costs $97 a year and GAP APP starts at $59 a month.'

type Env = Record<string, string | undefined>

function readAmount(raw: string | undefined, fallback: number): number {
  if (!raw || !raw.trim()) return fallback
  const n = Number(raw.trim())
  return Number.isFinite(n) && n > 0 && n < 100000 ? n : fallback
}

export function formatUsd(amount: number): string {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`
}

export type DisplayPrices = {
  productName: string
  currency: string
  monthly: number
  yearly: number
  /** What a year of monthly payments costs minus the yearly price. Never typed by hand. */
  yearlySaving: number
  /** Rounded down so the page never overstates the saving. */
  yearlySavingPercent: number
  monthlyLabel: string
  yearlyLabel: string
}

export function getDisplayPrices(env: Env = process.env): DisplayPrices {
  const monthly = readAmount(env[PRICING.displayOverrideEnv.monthly], PRICING.monthly)
  const yearly = readAmount(env[PRICING.displayOverrideEnv.yearly], PRICING.yearly)
  const fullYear = monthly * 12
  const yearlySaving = Math.max(0, Math.round((fullYear - yearly) * 100) / 100)
  const yearlySavingPercent = fullYear > 0 ? Math.floor((yearlySaving / fullYear) * 100) : 0
  return {
    productName: PRICING.productName,
    currency: PRICING.currency,
    monthly,
    yearly,
    yearlySaving,
    yearlySavingPercent,
    monthlyLabel: `${formatUsd(monthly)} a month`,
    yearlyLabel: `${formatUsd(yearly)} a year`,
  }
}

export function isBillingInterval(v: unknown): v is BillingInterval {
  return v === 'monthly' || v === 'yearly'
}
