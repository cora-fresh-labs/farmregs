import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { errorResponse } from '@/lib/http'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ abbr: string }> }
) {
  try {
    const { abbr } = await params
    const admin = getSupabaseAdmin()

    const { data: state, error: stateErr } = await admin
      .from('fr_states')
      .select('*')
      .eq('abbr', abbr.toUpperCase())
      .maybeSingle()

    if (stateErr || !state) {
      return NextResponse.json({ error: 'State not found' }, { status: 404 })
    }

    const { data: markets, error: marketsErr } = await admin
      .from('fr_markets')
      .select('id, name, slug, type, county, status, permit_required, last_verified')
      .eq('state_id', state.id)
      .order('name')

    if (marketsErr) throw new Error(marketsErr.message)

    return NextResponse.json({ ...state, markets: markets ?? [] })
  } catch (err) {
    return errorResponse(err, 'state detail', 'Failed to load state')
  }
}
