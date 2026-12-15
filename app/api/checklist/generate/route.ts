import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/supabase-server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getOwnFarmProfile } from '@/lib/farm'
import { regenerateChecklist, sortChecklistItems } from '@/lib/checklist-generator'
import { errorResponse } from '@/lib/http'

export async function POST() {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const profile = await getOwnFarmProfile(user)
    if (!profile || !profile.market_id) {
      return NextResponse.json({ error: 'Pin a market first' }, { status: 400 })
    }

    const admin = getSupabaseAdmin()
    const { data: market } = await admin
      .from('fr_markets')
      .select('*')
      .eq('id', profile.market_id)
      .maybeSingle()

    if (!market) return NextResponse.json({ error: 'Market not found' }, { status: 404 })

    const generated = await regenerateChecklist(admin, profile, market)

    const { data: freshItems } = await admin
      .from('fr_checklist_items')
      .select('*')
      .eq('farm_id', profile.id)
      .order('priority', { ascending: true })
      .order('section', { ascending: true })

    return NextResponse.json({ items: sortChecklistItems(freshItems || []), generated })
  } catch (err) {
    return errorResponse(err, 'checklist generate', 'Failed to generate checklist')
  }
}
