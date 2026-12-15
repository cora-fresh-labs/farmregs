/**
 * One place that reads FarmRegs environment variables.
 *
 * Rules:
 * - Prefer the new Supabase key names (publishable and secret keys).
 * - Fall back to the legacy names if only those are set, and log one warning
 *   that names the variable. Never log a value.
 * - Never throw at import time. Callers ask for what they need and get either
 *   the values or the list of missing names.
 */

export type EnvSource = Record<string, string | undefined>

export type EnvResult<T> =
  | { ok: true; value: T }
  | { ok: false; missing: string[] }

const warned = new Set<string>()

/** Exposed for tests only. */
export function resetEnvWarnings(): void {
  warned.clear()
}

function present(v: string | undefined): v is string {
  return typeof v === 'string' && v.trim() !== ''
}

function warnLegacy(oldName: string, newName: string): void {
  const key = `${oldName}->${newName}`
  if (warned.has(key)) return
  warned.add(key)
  console.warn(
    `[farmregs] Using legacy env var ${oldName}. Set ${newName} instead; the legacy Supabase keys are disabled on the project.`
  )
}

/**
 * Read a value by its new name, falling back to a legacy name.
 * Returns the value or null. The second element is the name that should be
 * reported as missing.
 */
export function readWithFallback(
  src: EnvSource,
  newName: string,
  oldName?: string
): string | null {
  const v = src[newName]
  if (present(v)) return v.trim()
  if (oldName) {
    const old = src[oldName]
    if (present(old)) {
      warnLegacy(oldName, newName)
      return old.trim()
    }
  }
  return null
}

/**
 * Public env values the browser can see. Each one is referenced literally so
 * Next.js inlines it into the client bundle.
 */
export function publicEnvSource(): EnvSource {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  }
}

export type SupabasePublicConfig = { url: string; key: string }
export type SupabaseAdminConfig = { url: string; key: string }

/** URL + publishable key. Used by the browser, the middleware and the cookie session client. */
export function getSupabasePublicConfig(src: EnvSource = publicEnvSource()): EnvResult<SupabasePublicConfig> {
  const url = readWithFallback(src, 'NEXT_PUBLIC_SUPABASE_URL')
  const key = readWithFallback(src, 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY')
  const missing: string[] = []
  if (!url) missing.push('NEXT_PUBLIC_SUPABASE_URL')
  if (!key) missing.push('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
  if (missing.length) return { ok: false, missing }
  return { ok: true, value: { url: url!, key: key! } }
}

/** URL + secret key. Server only. Bypasses row level security. */
export function getSupabaseAdminConfig(src: EnvSource = process.env): EnvResult<SupabaseAdminConfig> {
  const url = readWithFallback(src, 'NEXT_PUBLIC_SUPABASE_URL')
  const key = readWithFallback(src, 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY')
  const missing: string[] = []
  if (!url) missing.push('NEXT_PUBLIC_SUPABASE_URL')
  if (!key) missing.push('SUPABASE_SECRET_KEY')
  if (missing.length) return { ok: false, missing }
  return { ok: true, value: { url: url!, key: key! } }
}

export type OpenAIConfig = { apiKey: string; baseURL?: string }

export function getOpenAIConfig(src: EnvSource = process.env): EnvResult<OpenAIConfig> {
  const apiKey = readWithFallback(src, 'OPENAI_API_KEY')
  if (!apiKey) return { ok: false, missing: ['OPENAI_API_KEY'] }
  const baseURL = readWithFallback(src, 'OPENAI_BASE_URL') ?? undefined
  return { ok: true, value: { apiKey, baseURL } }
}

export type ResendConfig = { apiKey: string; from: string }

export const DEFAULT_RESEND_FROM = 'FarmRegs <lucile.seal@coraglobalprojects.com>'

export function getResendConfig(src: EnvSource = process.env): EnvResult<ResendConfig> {
  const apiKey = readWithFallback(src, 'RESEND_API_KEY')
  if (!apiKey) return { ok: false, missing: ['RESEND_API_KEY'] }
  const from = readWithFallback(src, 'RESEND_FROM_EMAIL') ?? DEFAULT_RESEND_FROM
  return { ok: true, value: { apiKey, from } }
}

/** Public site URL used in emails and Stripe redirects. */
export function getSiteUrl(src: EnvSource = process.env): string | null {
  const v = readWithFallback(src, 'NEXT_PUBLIC_SITE_URL')
  return v ? v.replace(/\/+$/, '') : null
}

/** Merge several results; returns the combined missing list or null when all are present. */
export function missingFrom(...results: EnvResult<unknown>[]): string[] | null {
  const missing = new Set<string>()
  for (const r of results) if (!r.ok) r.missing.forEach(m => missing.add(m))
  return missing.size ? Array.from(missing) : null
}
