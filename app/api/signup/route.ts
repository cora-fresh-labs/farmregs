import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getSessionUser } from '@/lib/supabase-server'
import { errorResponse } from '@/lib/http'
import { escapeLike } from '@/lib/farm'

function str(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t ? t.slice(0, max) : null
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const email = str(body.email, 254)?.toLowerCase() ?? null
    const farm_name = str(body.farm_name, 200)
    const name = str(body.name, 200)
    const state = str(body.state, 64)
    const farm_type: string[] = Array.isArray(body.farm_type)
      ? body.farm_type.filter((t: unknown): t is string => typeof t === 'string').slice(0, 12).map((t: string) => t.slice(0, 40))
      : []
    const acreageNum = body.acreage === '' || body.acreage == null ? null : Number.parseFloat(String(body.acreage))
    const acreage = acreageNum !== null && Number.isFinite(acreageNum) && acreageNum >= 0 ? acreageNum : null
    const country = body.country === 'AU' ? 'AU' : 'US'

    if (!email || !EMAIL_RE.test(email) || !farm_name || !state || farm_type.length === 0) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const admin = getSupabaseAdmin()

    // user_id only ever comes from the session cookie, never from the body.
    const user = await getSessionUser()
    const sessionOwnsEmail = !!user && !!email && user.email?.toLowerCase() === email

    const { data: existing } = await admin
      .from('farm_profiles')
      .select('id, email, user_id')
      .ilike('email', escapeLike(email))
      .limit(1)
      .maybeSingle()

    if (existing) {
      // Only the signed-in owner of this email may change the profile. Anyone else
      // gets the same success answer (so this route cannot be used to probe which
      // emails exist) and the magic link goes to the real owner.
      if (sessionOwnsEmail && (!existing.user_id || existing.user_id === user!.id)) {
        await admin
          .from('farm_profiles')
          .update({ farm_name, name, state, farm_type, acreage, country, user_id: user!.id })
          .eq('id', existing.id)
        return NextResponse.json({ success: true, farmId: existing.id })
      }
      return NextResponse.json({ success: true })
    }

    const { data: newProfile, error } = await admin
      .from('farm_profiles')
      .insert({
        email,
        farm_name,
        name,
        state,
        farm_type,
        acreage,
        country,
        ...(sessionOwnsEmail ? { user_id: user!.id } : {}),
      })
      .select('id')
      .single()

    if (error) throw new Error(error.message)
    if (!newProfile) throw new Error('Insert returned no row')
    const farmId = newProfile.id as string

    // Starter alerts for critical regulations that match this farm
    const { data: regs } = await admin
      .from('farm_regulations')
      .select('id, title, summary, farm_types, severity, country')
      .eq('country', country)

    if (regs) {
      const applicable = regs.filter(reg =>
        !reg.farm_types || reg.farm_types.length === 0 || reg.farm_types.some((t: string) => farm_type.includes(t))
      )
      const criticalRegs = applicable.filter(r => r.severity === 'critical')
      if (criticalRegs.length > 0) {
        await admin.from('farm_alerts').insert(criticalRegs.slice(0, 3).map(reg => ({
          farm_id: farmId,
          regulation_id: reg.id,
          alert_type: 'new_requirement',
          title: `Review required: ${reg.title}`,
          description: reg.summary?.substring(0, 200),
          action_required: 'Review this regulation and confirm your farm is compliant.',
          status: 'unread',
        })))
      }
    }

    return NextResponse.json({ success: true, farmId })
  } catch (err) {
    return errorResponse(err, 'signup', 'Failed to create farm profile')
  }
}
