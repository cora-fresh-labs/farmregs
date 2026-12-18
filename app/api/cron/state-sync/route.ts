import { NextRequest, NextResponse } from 'next/server'
import { cronGuard, getCached, setCache } from '@/lib/cron-helpers'
import { runFederalRegisterSync, type SyncResult } from '@/lib/federal-register-sync'

const CACHE_KEY = 'state-sync'
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000 // 7 days (runs weekly)

// Federal Register documents that name a state (any agency). Stored with source state_ag_dept.
const SEARCH_TERMS = [
  'cottage food law',
  'state agriculture department produce',
  'farmers market regulation',
  'state food safety',
  'state organic certification',
]

export async function GET(req: NextRequest) {
  const authErr = cronGuard(req)
  if (authErr) return authErr

  const cached = getCached<SyncResult>(CACHE_KEY, CACHE_TTL)
  if (cached) return NextResponse.json({ ...cached, fromCache: true })

  const result = await runFederalRegisterSync({
    source: 'state_ag_dept',
    terms: SEARCH_TERMS,
    perPage: 10,
    matchStates: true,
    alerts: 'matched_state',
  })
  setCache(CACHE_KEY, result)
  return NextResponse.json(result)
}
