import Landing from '@/components/Landing'
import { getDisplayPrices, FREE_FEATURES, PRO_ADDS } from '@/lib/pricing'

// Prices come from lib/pricing.ts and its env overrides at request time.
export const dynamic = 'force-dynamic'

export default function HomePage() {
  const p = getDisplayPrices()
  return (
    <Landing
      proPriceLine={`${p.productName} adds, for ${p.monthlyLabel} or ${p.yearlyLabel}`}
      freeFeatures={FREE_FEATURES}
      proFeatures={PRO_ADDS}
    />
  )
}
