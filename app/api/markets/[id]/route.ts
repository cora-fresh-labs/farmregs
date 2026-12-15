import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { errorResponse } from '@/lib/http'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const admin = getSupabaseAdmin()
    const isUuid = UUID_RE.test(id)

    // Slugs can repeat across states, so narrow by ?state=XX when the page passes it.
    const stateAbbr = new URL(req.url).searchParams.get('state')
    let stateId: string | null = null
    if (stateAbbr && !isUuid) {
      const { data: st } = await admin
        .from('fr_states')
        .select('id')
        .eq('abbr', stateAbbr.toUpperCase())
        .maybeSingle()
      stateId = st?.id ?? null
    }

    let query = admin.from('fr_markets').select('*')
    query = isUuid ? query.eq('id', id) : query.eq('slug', id)
    if (stateId) query = query.eq('state_id', stateId)
    const { data: market, error } = await query.limit(1).maybeSingle()

    if (error || !market) {
      return NextResponse.json({ error: 'Market not found' }, { status: 404 })
    }

    const { data: state } = await admin
      .from('fr_states')
      .select('abbr, name')
      .eq('id', market.state_id)
      .maybeSingle()

    return NextResponse.json({ ...market, state })
  } catch (err) {
    return errorResponse(err, 'market detail', 'Failed to load market')
  }
}
