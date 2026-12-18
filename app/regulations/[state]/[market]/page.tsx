'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import NotSetUp from '@/components/NotSetUp'
import Breadcrumb from '@/components/Breadcrumb'
import MarketDetail from '@/components/MarketDetail'
import QuickFacts from '@/components/QuickFacts'
import { useUser } from '@/lib/hooks/useUser'
import type { Market } from '@/lib/supabase'

type MarketWithState = Market & {
  state: { abbr: string; name: string }
}

const STATUS_STYLE: Record<string, string> = {
  Unrestricted: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  'Permit Required': 'bg-amber-100 text-amber-800 border-amber-200',
  Prohibited: 'bg-red-100 text-red-800 border-red-200',
  'No Local Rules': 'bg-gray-100 text-gray-700 border-gray-200',
}

export default function MarketPage() {
  const params = useParams<{ state: string; market: string }>()
  const { user } = useUser()
  const [data, setData] = useState<MarketWithState | null>(null)
  const [loading, setLoading] = useState(true)
  const [pinning, setPinning] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [pinError, setPinError] = useState('')
  const [notSetUp, setNotSetUp] = useState(false)

  useEffect(() => {
    if (!params.market) return
    const qs = params.state ? `?state=${encodeURIComponent(params.state)}` : ''
    fetch(`/api/markets/${encodeURIComponent(params.market)}${qs}`)
      .then(async r => {
        if (r.status === 503) { setNotSetUp(true); return }
        if (!r.ok) return
        setData(await r.json())
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [params.market, params.state])

  const handlePin = async () => {
    if (!data || pinning) return
    setPinning(true)
    try {
      const res = await fetch('/api/profile/pin-market', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ market_id: data.id }),
      })
      if (res.ok) setPinned(true)
      else setPinError('Could not save your market. Please try again.')
    } catch {
      setPinError('Could not save your market. Please try again.')
    } finally {
      setPinning(false)
    }
  }

  if (notSetUp) {
    return (
      <div className="min-h-screen bg-[var(--white)]">
        <Header />
        <NotSetUp what="Market regulations" />
      </div>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--white)] flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-[var(--navy)] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-[var(--slate)] font-[family-name:var(--font-body)]">Loading market data...</p>
        </div>
      </div>
    )
  }

  if (!data || !data.name) {
    return (
      <div className="min-h-screen bg-[var(--white)] flex items-center justify-center">
        <div className="text-center">
          <p className="text-[var(--slate)] font-[family-name:var(--font-body)] mb-4">Market not found.</p>
          <Link href="/regulations" className="text-[var(--ocean)] hover:underline font-[family-name:var(--font-body)]">Back to map</Link>
        </div>
      </div>
    )
  }

  const stateAbbr = data.state?.abbr || params.state?.toUpperCase() || ''
  const stateName = data.state?.name || stateAbbr

  return (
    <div className="min-h-screen bg-[var(--white)]">
      <Header />

      <main className="max-w-6xl mx-auto px-4 py-8">
        <Breadcrumb crumbs={[
          { label: 'Regulations', href: '/regulations' },
          { label: stateName, href: `/regulations/${stateAbbr.toLowerCase()}` },
          { label: data.name },
        ]} />

        {/* Market hero */}
        <div className="bg-white rounded-lg border border-[var(--rule)] p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-2">
            <h1 className="font-[family-name:var(--font-heading)] text-2xl font-semibold text-[var(--navy)]">{data.name}</h1>
            {data.status && (
              <span className={`inline-block px-3 py-1 rounded-full text-sm font-medium border ${STATUS_STYLE[data.status] || 'bg-gray-100 text-gray-700 border-gray-200'}`}>
                {data.status}
              </span>
            )}
            {pinned && (
              <span className="inline-block px-3 py-1 rounded-full text-sm font-medium bg-emerald-100 text-emerald-800 border border-emerald-200">
                Your Market
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--slate)] font-[family-name:var(--font-body)]">
            {data.type && <span>{data.type}</span>}
            {data.county && <span>· {data.county} County</span>}
            {data.last_verified && <span className="font-[family-name:var(--font-mono)] text-xs text-[var(--muted)]">· Last verified: {data.last_verified}</span>}
            {user && !pinned && (
              <button
                onClick={handlePin}
                disabled={pinning}
                className="ml-auto bg-[var(--navy)] text-white px-4 py-2 rounded-lg text-sm font-[family-name:var(--font-body)] font-medium hover:bg-[var(--navy-deep)] disabled:opacity-50 transition-colors"
              >
                {pinning ? 'Pinning...' : 'This is my market'}
              </button>
            )}
            {pinned && (
              <Link href="/dashboard" className="ml-auto text-sm text-[var(--ocean)] hover:underline">
                Go to your checklist
              </Link>
            )}
            {pinError && <span className="text-sm text-red-700">{pinError}</span>}
          </div>
        </div>

        {/* Two-column layout: detail + quick facts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <MarketDetail market={data} />
          </div>
          <div>
            <QuickFacts market={data} />
          </div>
        </div>
      </main>
    </div>
  )
}
