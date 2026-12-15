import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/supabase-server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getOwnFarmProfile } from '@/lib/farm'
import { errorResponse } from '@/lib/http'

function str(v: unknown, max = 500): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t ? t.slice(0, max) : null
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    // The farm always comes from the signed-in user. Any farm_id in the body is ignored.
    const profile = await getOwnFarmProfile(user)
    if (!profile) return NextResponse.json({ error: 'Profile not found' }, { status: 404 })
    const farm_id = profile.id as string

    const body = await req.json().catch(() => ({}))
    const doc_type = str(body.doc_type, 64)
    const doc_name = str(body.doc_name, 200)
    const expiry_date = str(body.expiry_date, 32)
    const issuing_body = str(body.issuing_body, 200)
    const notes = str(body.notes, 2000)

    if (!doc_type || !doc_name) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }
    if (expiry_date && Number.isNaN(new Date(expiry_date).getTime())) {
      return NextResponse.json({ error: 'Invalid expiry date' }, { status: 400 })
    }

    let status = 'active'
    let days = 0
    if (expiry_date) {
      days = Math.ceil((new Date(expiry_date).getTime() - Date.now()) / 86400000)
      if (days < 0) status = 'expired'
      else if (days <= 60) status = 'expiring_soon'
    }

    const admin = getSupabaseAdmin()
    const { data: document, error } = await admin
      .from('farm_documents')
      .insert({ farm_id, doc_type, doc_name, expiry_date, issuing_body, notes, status })
      .select('*')
      .single()

    if (error) throw new Error(error.message)

    if (status === 'expiring_soon' || status === 'expired') {
      await admin.from('farm_alerts').insert({
        farm_id,
        alert_type: 'doc_expiring',
        title: status === 'expired' ? `${doc_name} has expired` : `${doc_name} expires in ${days} days`,
        description: `Your ${doc_type.replace(/_/g, ' ')} document needs renewal attention.`,
        action_required: 'Contact the issuing body to begin the renewal process.',
        due_date: expiry_date,
        status: 'unread',
      })
    }

    return NextResponse.json({ document })
  } catch (err) {
    return errorResponse(err, 'document create', 'Failed to create document')
  }
}
