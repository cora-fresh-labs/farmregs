import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { User } from '@supabase/supabase-js'
import { getSupabasePublicConfig } from './env'
import { NotConfiguredError } from './http'

/**
 * Cookie session client for server components and route handlers.
 * Throws NotConfiguredError when the public Supabase env is missing.
 */
export async function createSupabaseServer() {
  const cfg = getSupabasePublicConfig()
  if (!cfg.ok) throw new NotConfiguredError(cfg.missing)
  const cookieStore = await cookies()

  return createServerClient(cfg.value.url, cfg.value.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // Server Components cannot set cookies; middleware refreshes them.
        }
      },
    },
  })
}

/** The signed-in user, or null. Throws NotConfiguredError when env is missing. */
export async function getSessionUser(): Promise<User | null> {
  const supabase = await createSupabaseServer()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data?.user) return null
  return data.user
}
