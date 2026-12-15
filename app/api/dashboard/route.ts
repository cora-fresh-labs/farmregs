import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/supabase-server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getOwnFarmProfile } from '@/lib/farm'
import { errorResponse } from '@/lib/http'
import { sortChecklistItems } from '@/lib/checklist-generator'

export async function GET() {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const profile = await getOwnFarmProfile(user)
    if (!profile) return NextResponse.json({ error: 'Farm profile not found' }, { status: 404 })

    const admin = getSupabaseAdmin()

    // Documents with status worked out from the expiry date
    const { data: rawDocs } = await admin
      .from('farm_documents')
      .select('*')
      .eq('farm_id', profile.id)
      .order('expiry_date', { ascending: true })

    const today = Date.now()
    const documents = (rawDocs || []).map(doc => {
      if (!doc.expiry_date) return doc
      const daysUntil = Math.ceil((new Date(doc.expiry_date).getTime() - today) / 86400000)
      let status = 'active'
      if (daysUntil < 0) status = 'expired'
      else if (daysUntil <= 60) status = 'expiring_soon'
      return { ...doc, status }
    })

    // Regulations for this farm's country, state and type
    const farmCountry = profile.country || 'US'
    const { data: allRegs } = await admin
      .from('farm_regulations')
      .select('*')
      .eq('country', farmCountry)
      .order('severity', { ascending: true })

    const regulations = (allRegs || []).filter(reg => {
      const stateMatch = !reg.state || reg.state === profile.state
      if (!stateMatch) return false
      if (!reg.farm_types || reg.farm_types.length === 0) return true
      if (!profile.farm_type || profile.farm_type.length === 0) return true
      return reg.farm_types.some((t: string) => profile.farm_type.includes(t))
    })

    const { data: alerts } = await admin
      .from('farm_alerts')
      .select('*')
      .eq('farm_id', profile.id)
      .order('created_at', { ascending: false })

    let pinnedMarket = null
    let checklistItems = null
    if (profile.market_id) {
      const { data: market } = await admin
        .from('fr_markets')
        .select('*, fr_states!inner(abbr, name)')
        .eq('id', profile.market_id)
        .maybeSingle()

      if (market) {
        const { fr_states, ...rest } = market as Record<string, unknown>
        pinnedMarket = { ...rest, state: fr_states }
      }

      const { data: items } = await admin
        .from('fr_checklist_items')
        .select('*')
        .eq('farm_id', profile.id)
        .order('priority', { ascending: true })
        .order('section', { ascending: true })
      checklistItems = items ? sortChecklistItems(items) : items
    }

    return NextResponse.json({
      profile,
      documents,
      regulations,
      alerts: alerts || [],
      pinnedMarket,
      checklistItems,
    })
  } catch (err) {
    return errorResponse(err, 'dashboard', 'Internal server error')
  }
}
