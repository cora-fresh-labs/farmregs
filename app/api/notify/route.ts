import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { getSessionUser } from '@/lib/supabase-server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getOwnFarmProfile } from '@/lib/farm'
import { getResendConfig, getSiteUrl } from '@/lib/env'
import { errorResponse, notConfigured } from '@/lib/http'

/**
 * Sends the signed-in user a compliance digest, to their own profile email only.
 * Nobody can trigger an email to another person through this route.
 */

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const FARM_TYPE_LABELS: Record<string, string> = {
  row_crop: 'Row Crops', livestock: 'Livestock', organic: 'Organic',
  dairy: 'Dairy', specialty_crop: 'Specialty Crop', aquaculture: 'Aquaculture',
  grain_broadacre: 'Grain/Broadacre', horticulture: 'Horticulture',
  viticulture: 'Viticulture', mixed: 'Mixed',
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const resendCfg = getResendConfig()
    if (!resendCfg.ok) return notConfigured(resendCfg.missing)

    const farmProfile = await getOwnFarmProfile(user)
    if (!farmProfile) return NextResponse.json({ error: 'Profile not found' }, { status: 404 })

    const admin = getSupabaseAdmin()
    const { data: rawDocs } = await admin
      .from('farm_documents')
      .select('*')
      .eq('farm_id', farmProfile.id)

    const today = Date.now()
    const daysUntil = (d: string) => Math.ceil((new Date(d).getTime() - today) / 86400000)
    const expiringDocs = (rawDocs || [])
      .filter(doc => doc.expiry_date && daysUntil(doc.expiry_date) >= 0 && daysUntil(doc.expiry_date) <= 90)
      .sort((a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime())

    const { data: alerts } = await admin
      .from('farm_alerts')
      .select('*')
      .eq('farm_id', farmProfile.id)
      .eq('status', 'unread')
      .limit(5)

    const siteUrl = getSiteUrl() ?? new URL(req.url).origin

    const docRows = expiringDocs.length > 0
      ? expiringDocs.map(doc => {
          const days = daysUntil(doc.expiry_date)
          return `<tr><td style="padding: 10px; border-bottom: 1px solid #eee;">${esc(doc.doc_name)}</td><td style="padding: 10px; border-bottom: 1px solid #eee; color: ${days <= 30 ? '#dc2626' : '#d97706'};">${days} days</td></tr>`
        }).join('')
      : '<tr><td colspan="2" style="padding: 10px; color: #666;">No documents expiring in the next 90 days</td></tr>'

    const alertRows = (alerts || []).length > 0
      ? (alerts || []).map(a => `<li style="margin-bottom: 10px;"><strong>${esc(a.title)}</strong>${a.action_required ? `<br><span style="color: #666; font-size: 14px;">${esc(a.action_required)}</span>` : ''}</li>`).join('')
      : '<li style="color: #666;">No active alerts</li>'

    const types = (farmProfile.farm_type || []).map((t: string) => FARM_TYPE_LABELS[t] || t).join(', ')

    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; background: #faf7f0;">
  <div style="background: #1b4332; padding: 30px; text-align: center;">
    <h1 style="color: white; margin: 0; font-size: 24px;">FarmRegs digest</h1>
    <p style="color: #86efac; margin-top: 8px;">${esc(farmProfile.farm_name)}, ${esc(farmProfile.state)}</p>
  </div>
  <div style="padding: 30px; background: white; margin: 20px 0; border-radius: 12px;">
    <p style="color: #374151; font-size: 16px;">Hi ${esc(farmProfile.name || 'there')},</p>
    <p style="color: #6b7280;">Here is your compliance summary for <strong>${esc(farmProfile.farm_name)}</strong> (${esc(types)}, ${esc(farmProfile.state)}).</p>
    <h2 style="color: #1b4332; border-bottom: 2px solid #d1fae5; padding-bottom: 10px;">Documents expiring soon</h2>
    <table style="width: 100%; border-collapse: collapse;">
      <thead><tr style="background: #f0fdf4;"><th style="padding: 10px; text-align: left;">Document</th><th style="padding: 10px; text-align: left;">Days until expiry</th></tr></thead>
      <tbody>${docRows}</tbody>
    </table>
    <h2 style="color: #1b4332; border-bottom: 2px solid #d1fae5; padding-bottom: 10px; margin-top: 30px;">Action items</h2>
    <ul style="padding-left: 20px; line-height: 1.8;">${alertRows}</ul>
    <div style="background: #f0fdf4; border-radius: 8px; padding: 20px; margin-top: 30px; text-align: center;">
      <a href="${esc(siteUrl)}/dashboard" style="background: #2d6a4f; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">Open your dashboard</a>
    </div>
  </div>
  <div style="padding: 20px; text-align: center; color: #9ca3af; font-size: 12px;">
    <p>FarmRegs is not legal advice. Check with a qualified adviser for compliance decisions.</p>
    <p>You get this because you asked for a digest from your FarmRegs dashboard.</p>
  </div>
</body>
</html>`

    const resend = new Resend(resendCfg.value.apiKey)
    const { error } = await resend.emails.send({
      from: resendCfg.value.from,
      to: farmProfile.email,
      subject: `FarmRegs: ${expiringDocs.length > 0 ? `${expiringDocs.length} document(s) need attention` : 'your compliance summary'} for ${String(farmProfile.farm_name || 'your farm')}`,
      html,
    })
    if (error) throw new Error(error.message)

    return NextResponse.json({ success: true })
  } catch (err) {
    return errorResponse(err, 'notify', 'Failed to send email')
  }
}
