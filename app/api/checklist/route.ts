import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/supabase-server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getOwnFarmProfile } from '@/lib/farm'
import { errorResponse } from '@/lib/http'
import { sortChecklistItems } from '@/lib/checklist-generator'

// GET: checklist items for the signed-in user's own farm
export async function GET() {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const profile = await getOwnFarmProfile(user)
    if (!profile) return NextResponse.json({ error: 'Profile not found' }, { status: 404 })

    const { data: items } = await getSupabaseAdmin()
      .from('fr_checklist_items')
      .select('*')
      .eq('farm_id', profile.id)
      .order('priority', { ascending: true })
      .order('section', { ascending: true })

    return NextResponse.json({ items: sortChecklistItems(items || []) })
  } catch (err) {
    return errorResponse(err, 'checklist GET', 'Failed to fetch checklist')
  }
}

// PATCH: tick or untick one item. Only items on the caller's own farm can change.
export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await req.json().catch(() => ({}))
    const { id, is_checked } = body as { id?: unknown; is_checked?: unknown }
    if (typeof id !== 'string' || !id || typeof is_checked !== 'boolean') {
      return NextResponse.json({ error: 'id and is_checked required' }, { status: 400 })
    }

    const profile = await getOwnFarmProfile(user)
    if (!profile) return NextResponse.json({ error: 'Profile not found' }, { status: 404 })

    const now = new Date().toISOString()
    const { data, error } = await getSupabaseAdmin()
      .from('fr_checklist_items')
      .update({ is_checked, checked_at: is_checked ? now : null, updated_at: now })
      .eq('id', id)
      .eq('farm_id', profile.id)
      .select('id')

    if (error) throw new Error(error.message)
    if (!data || data.length === 0) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    return errorResponse(err, 'checklist PATCH', 'Failed to update checklist')
  }
}
