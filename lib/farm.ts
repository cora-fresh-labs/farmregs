import type { User } from '@supabase/supabase-js'
import { getSupabaseAdmin } from './supabase'

/** Escape LIKE wildcards so an email is matched literally (case-insensitive). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, ch => `\\${ch}`)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FarmProfileRow = Record<string, any> & { id: string }

/**
 * The signed-in user's own farm profile. Looks up by user_id first, then by
 * the verified email on the account (and links user_id the first time).
 * Never takes a farm id from the request.
 */
export async function getOwnFarmProfile(user: User): Promise<FarmProfileRow | null> {
  const admin = getSupabaseAdmin()
  const { data: byUserId } = await admin
    .from('farm_profiles')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle()
  if (byUserId) return byUserId

  if (!user.email) return null
  // Supabase stores sign-in emails in lower case; older profiles may not be.
  const { data: byEmail } = await admin
    .from('farm_profiles')
    .select('*')
    .ilike('email', escapeLike(user.email))
    .limit(1)
    .maybeSingle()
  if (!byEmail) return null

  if (!byEmail.user_id) {
    await admin.from('farm_profiles').update({ user_id: user.id }).eq('id', byEmail.id)
    byEmail.user_id = user.id
  } else if (byEmail.user_id !== user.id) {
    // Profile with this email belongs to a different account id. Do not hand it over.
    return null
  }
  return byEmail
}
