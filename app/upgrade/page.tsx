import Link from 'next/link'
import Header from '@/components/Header'
import UpgradeButtons from '@/components/UpgradeButtons'
import { getDisplayPrices, formatUsd, PRO_FEATURES, FREE_FEATURES, WHY_THIS_PRICE } from '@/lib/pricing'
import { isBillingEnabled } from '@/lib/stripe'

// Reads env at request time, so prices and the billing switch follow the deployment's env.
export const dynamic = 'force-dynamic'

function Tick() {
  return (
    <svg className="mt-0.5 shrink-0" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

export default async function UpgradePage({ searchParams }: { searchParams: Promise<{ billing?: string }> }) {
  const prices = getDisplayPrices()
  const billingEnabled = isBillingEnabled()
  const { billing } = await searchParams

  return (
    <div className="min-h-screen bg-[var(--white)]">
      <Header />

      <main className="max-w-3xl mx-auto px-6 py-16">
        <div className="text-center mb-10">
          <h1 className="font-[family-name:var(--font-heading)] text-3xl font-semibold text-[var(--navy)] mb-3">
            {prices.productName}
          </h1>
          <p className="text-[var(--slate)] font-[family-name:var(--font-body)] text-lg">
            Ask Fairchild to draft it, and get the whole draft.
          </p>
        </div>

        {billing === 'cancelled' && (
          <p role="status" className="text-center text-sm text-[var(--slate)] font-[family-name:var(--font-body)] mb-6">
            Checkout was cancelled. You have not been charged.
          </p>
        )}

        <div className="grid sm:grid-cols-2 gap-4 mb-8">
          <div className="bg-white rounded-2xl border border-[var(--rule)] p-6" data-testid="price-monthly">
            <div className="text-xs uppercase tracking-wider text-[var(--muted)] font-[family-name:var(--font-mono)] mb-2">Monthly</div>
            <div className="font-[family-name:var(--font-heading)] text-4xl font-bold text-[var(--navy)]">{formatUsd(prices.monthly)}</div>
            <div className="text-[var(--muted)] font-[family-name:var(--font-mono)] text-sm">a month, {prices.currency}</div>
          </div>
          <div className="bg-white rounded-2xl border border-[var(--rule)] p-6" data-testid="price-yearly">
            <div className="text-xs uppercase tracking-wider text-[var(--muted)] font-[family-name:var(--font-mono)] mb-2">Yearly</div>
            <div className="font-[family-name:var(--font-heading)] text-4xl font-bold text-[var(--navy)]">{formatUsd(prices.yearly)}</div>
            <div className="text-[var(--muted)] font-[family-name:var(--font-mono)] text-sm">a year, {prices.currency}</div>
            {prices.yearlySaving > 0 && (
              <div className="mt-2 text-sm text-[var(--teal)] font-[family-name:var(--font-body)]" data-testid="yearly-saving">
                Saves {formatUsd(prices.yearlySaving)} compared with 12 monthly payments ({prices.yearlySavingPercent}% less).
              </div>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[var(--rule)] p-6 mb-8">
          <h2 className="font-[family-name:var(--font-heading)] text-xl font-semibold text-[var(--navy)] mb-4">What Pro adds</h2>
          <ul className="space-y-3 mb-6">
            {PRO_FEATURES.map(f => (
              <li key={f} className="flex items-start gap-3 text-sm text-[var(--ink)] font-[family-name:var(--font-body)]">
                <Tick />
                <span>{f}</span>
              </li>
            ))}
          </ul>

          <h2 className="font-[family-name:var(--font-heading)] text-lg font-semibold text-[var(--navy)] mb-3">Free plan, no card needed</h2>
          <ul className="space-y-2 mb-6">
            {FREE_FEATURES.map(f => (
              <li key={f} className="flex items-start gap-3 text-sm text-[var(--slate)] font-[family-name:var(--font-body)]">
                <Tick />
                <span>{f}</span>
              </li>
            ))}
          </ul>

          <UpgradeButtons
            enabled={billingEnabled}
            monthlyLabel={`Pay ${prices.monthlyLabel}`}
            yearlyLabel={`Pay ${prices.yearlyLabel}`}
          />

          <p className="text-xs text-[var(--muted)] font-[family-name:var(--font-body)] mt-4">
            Cancel any time from the billing page. Payments are handled by Stripe.
          </p>
        </div>

        <p className="text-sm text-[var(--slate)] font-[family-name:var(--font-body)] mb-8" data-testid="why-this-price">
          Why this price: it sits in the same range as other record-keeping and compliance tools for growers. {WHY_THIS_PRICE}
        </p>

        <div className="text-center">
          <Link href="/dashboard" className="text-sm text-[var(--ocean)] hover:underline font-[family-name:var(--font-body)]">
            Back to dashboard
          </Link>
        </div>
      </main>
    </div>
  )
}
