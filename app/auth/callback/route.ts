import { NextResponse, type NextRequest } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase-server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getOwnFarmProfile } from '@/lib/farm'
import { NotConfiguredError } from '@/lib/http'
import { safeNextPath } from '@/lib/redirect'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const next = safeNextPath(searchParams.get('next'))

  if (!code) return NextResponse.redirect(new URL('/', request.url))

  try {
    const supabase = await createSupabaseServer()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) return NextResponse.redirect(new URL('/?signin=failed', request.url))

    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      // Make sure the admin client is configured before we look anything up.
      getSupabaseAdmin()
      const profile = await getOwnFarmProfile(user)
      if (!profile) {
        // Signed in (Google or magic link) but no farm profile yet
        return NextResponse.redirect(new URL('/?setup=true', request.url))
      }
    }

    return NextResponse.redirect(new URL(next, request.url))
  } catch (err) {
    if (err instanceof NotConfiguredError) {
      console.warn(`[farmregs] Not configured: missing env ${err.missing.join(',')}`)
      return NextResponse.redirect(new URL('/?signin=unavailable', request.url))
    }
    console.error('[farmregs] auth callback:', err instanceof Error ? err.message : err)
    return NextResponse.redirect(new URL('/?signin=failed', request.url))
  }
}
