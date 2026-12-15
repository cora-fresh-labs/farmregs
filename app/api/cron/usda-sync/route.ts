import { NextRequest, NextResponse } from 'next/server'
import { cronGuard, getCached, setCache } from '@/lib/cron-helpers'
import { runFederalRegisterSync, type SyncResult } from '@/lib/federal-register-sync'

const CACHE_KEY = 'usda-sync'
const CACHE_TTL = 24 * 60 * 60 * 1000 // 24 hours

// USDA rules in the Federal Register: FSMA, organic, GAP.
const SEARCH_TERMS = [
  'FSMA produce safety rule',
  'organic certification USDA',
  'Good Agricultural Practices',
  'food safety modernization act',
  'agricultural water testing',
]

export async function GET(req: NextRequest) {
  const authErr = cronGuard(req)
  if (authErr) return authErr

  const cached = getCached<SyncResult>(CACHE_KEY, CACHE_TTL)
  if (cached) return NextResponse.json({ ...cached, fromCache: true })

  const result = await runFederalRegisterSync({
    source: 'USDA',
    terms: SEARCH_TERMS,
    agency: 'agriculture-department',
    perPage: 5,
    alerts: 'all_us_farms',
  })
  setCache(CACHE_KEY, result)
  return NextResponse.json(result)
}
