import { NextRequest, NextResponse } from 'next/server'
import { cronGuard, getCached, setCache } from '@/lib/cron-helpers'
import { runFederalRegisterSync, type SyncResult } from '@/lib/federal-register-sync'

const CACHE_KEY = 'epa-sync'
const CACHE_TTL = 24 * 60 * 60 * 1000 // 24 hours

// EPA rules in the Federal Register: pesticides and water.
const SEARCH_TERMS = [
  'pesticide registration agricultural',
  'WOTUS waters of the united states',
  'agricultural water quality',
  'NPDES concentrated animal feeding',
  'pesticide applicator certification',
]

export async function GET(req: NextRequest) {
  const authErr = cronGuard(req)
  if (authErr) return authErr

  const cached = getCached<SyncResult>(CACHE_KEY, CACHE_TTL)
  if (cached) return NextResponse.json({ ...cached, fromCache: true })

  const result = await runFederalRegisterSync({
    source: 'EPA',
    terms: SEARCH_TERMS,
    agency: 'environmental-protection-agency',
    perPage: 5,
    alerts: 'none',
  })
  setCache(CACHE_KEY, result)
  return NextResponse.json(result)
}
