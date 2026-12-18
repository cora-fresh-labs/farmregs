import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/supabase-server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getOwnFarmProfile } from '@/lib/farm'
import { regenerateChecklist } from '@/lib/checklist-generator'
import { errorResponse } from '@/lib/http'

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await req.json().catch(() => ({}))
    const market_id = (body as { market_id?: unknown }).market_id
    if (typeof market_id !== 'string' || !market_id) {
      return NextResponse.json({ error: 'market_id required' }, { status: 400 })
    }

    const admin = getSupabaseAdmin()
    const { data: market } = await admin
      .from('fr_markets')
      .select('*')
      .eq('id', market_id)
      .maybeSingle()
    if (!market) return NextResponse.json({ error: 'Market not found' }, { status: 404 })

    const profile = await getOwnFarmProfile(user)
    if (!profile) return NextResponse.json({ error: 'Profile not found' }, { status: 404 })

    await admin.from('farm_profiles').update({ market_id }).eq('id', profile.id)
    const generated = await regenerateChecklist(admin, { ...profile, market_id }, market)

    return NextResponse.json({ success: true, generated })
  } catch (err) {
    return errorResponse(err, 'pin market', 'Failed to pin market')
  }
}
