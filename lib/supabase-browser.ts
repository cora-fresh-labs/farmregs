import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabasePublicConfig } from './env'

let client: SupabaseClient | null = null

/**
 * Browser client, or null when the public Supabase env is not set.
 * Callers must show a "not set up yet" state instead of crashing.
 */
export function createSupabaseBrowser(): SupabaseClient | null {
  if (client) return client
  const cfg = getSupabasePublicConfig()
  if (!cfg.ok) return null
  client = createBrowserClient(cfg.value.url, cfg.value.key)
  return client
}
