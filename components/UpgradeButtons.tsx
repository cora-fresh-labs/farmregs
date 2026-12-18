'use client'

import { useState } from 'react'
import Link from 'next/link'

type Props = { enabled: boolean; monthlyLabel: string; yearlyLabel: string }

const BUTTON =
  'w-full py-3.5 rounded-lg font-[family-name:var(--font-body)] font-medium text-sm transition-colors'

export default function UpgradeButtons({ enabled, monthlyLabel, yearlyLabel }: Props) {
  const [busy, setBusy] = useState<'monthly' | 'yearly' | null>(null)
  const [message, setMessage] = useState<React.ReactNode>(null)

  if (!enabled) {
    return (
      <button disabled className={`${BUTTON} bg-[var(--navy)] text-white opacity-60 cursor-not-allowed`}>
        Billing is not switched on yet
      </button>
    )
  }

  async function start(interval: 'monthly' | 'yearly') {
    setBusy(interval)
    setMessage(null)
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interval }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && typeof data.url === 'string') {
        window.location.assign(data.url)
        return
      }
      if (res.status === 401) {
        setMessage(
          <>
            Please <Link href="/" className="underline">sign in</Link> first, then come back to this page.
          </>
        )
      } else if (res.status === 409) {
        setMessage('You already have FarmRegs Pro.')
      } else if (res.status === 503) {
        setMessage('Billing is not switched on yet.')
      } else {
        setMessage('Could not start checkout. Please try again later.')
      }
    } catch {
      setMessage('Could not start checkout. Please try again later.')
    }
    setBusy(null)
  }

  return (
    <div className="space-y-3">
      <button
        onClick={() => start('monthly')}
        disabled={busy !== null}
        className={`${BUTTON} bg-[var(--navy)] text-white hover:bg-[var(--navy-deep)] disabled:opacity-60`}
      >
        {busy === 'monthly' ? 'Opening checkout...' : monthlyLabel}
      </button>
      <button
        onClick={() => start('yearly')}
        disabled={busy !== null}
        className={`${BUTTON} border border-[var(--navy)] text-[var(--navy)] hover:bg-[var(--off)] disabled:opacity-60`}
      >
        {busy === 'yearly' ? 'Opening checkout...' : yearlyLabel}
      </button>
      {message && (
        <p role="status" className="text-sm text-[var(--slate)] font-[family-name:var(--font-body)]">
          {message}
        </p>
      )}
    </div>
  )
}
