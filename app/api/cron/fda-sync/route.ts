import { NextRequest, NextResponse } from 'next/server'
import { cronGuard, getCached, setCache } from '@/lib/cron-helpers'
import { runFederalRegisterSync, type SyncResult } from '@/lib/federal-register-sync'

const CACHE_KEY = 'fda-sync'
const CACHE_TTL = 24 * 60 * 60 * 1000 // 24 hours

// FDA rules in the Federal Register: produce safety and food facilities.
const SEARCH_TERMS = [
  'produce safety',
  'food safety modernization',
  'fresh-cut produce',
  'agricultural water',
  'food facility registration',
]

export async function GET(req: NextRequest) {
  const authErr = cronGuard(req)
  if (authErr) return authErr

  const cached = getCached<SyncResult>(CACHE_KEY, CACHE_TTL)
  if (cached) return NextResponse.json({ ...cached, fromCache: true })

  const result = await runFederalRegisterSync({
    source: 'FDA',
    terms: SEARCH_TERMS,
    agency: 'food-and-drug-administration',
    perPage: 5,
    alerts: 'none',
  })
  setCache(CACHE_KEY, result)
  return NextResponse.json(result)
}
