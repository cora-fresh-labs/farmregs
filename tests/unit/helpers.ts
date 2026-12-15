import { vi } from 'vitest'

/** Every env name the app reads. Cleared before each route test so the real shell env never leaks in. */
export const ALL_ENV = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'OPENAI_API_KEY',
  'OPENAI_BASE_URL',
  'RESEND_API_KEY',
  'RESEND_FROM_EMAIL',
  'CRON_SECRET',
  'FEDERAL_REGISTER_API_BASE',
  'NEXT_PUBLIC_SITE_URL',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_PRICE_ID_MONTHLY',
  'STRIPE_PRICE_ID_YEARLY',
  'STRIPE_ALLOW_LIVE',
  'STRIPE_API_BASE',
  'FARMREGS_PRICE_MONTHLY',
  'FARMREGS_PRICE_YEARLY',
  'NEXT_PUBLIC_CONTACT_EMAIL',
]

export function clearEnv(): void {
  for (const name of ALL_ENV) vi.stubEnv(name, '')
}
