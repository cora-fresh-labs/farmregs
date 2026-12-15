import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { errorResponse } from '@/lib/http'
import { listChanges, parseChangeFilters } from '@/lib/changes'

// Public. GET /api/changes?state=CA&severity=critical&source=USDA&q=water&page=2
export async function GET(req: NextRequest) {
  try {
    const filters = parseChangeFilters(req.nextUrl.searchParams)
    const page = await listChanges(getSupabaseAdmin(), filters)
    return NextResponse.json(
      { ...page, filters },
      // Short shared cache: the feed changes at most a few times a day.
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } }
    )
  } catch (err) {
    return errorResponse(err, 'changes', 'Failed to load changes')
  }
}
