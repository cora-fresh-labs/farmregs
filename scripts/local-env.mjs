// Env for running FarmRegs against the local fakes. Made-up values only.
// Every env name the app reads is set here, so nothing from a real .env file
// or the shell can point the app at a live service.

import fs from 'node:fs'
import path from 'node:path'

export const APP_PORT = Number(process.env.FARMREGS_PORT || 3417)
export const FAKE_SUPABASE_PORT = 54417
export const FAKE_OPENAI_PORT = 54418

/**
 * @param {{ openai?: boolean, stripe?: boolean }} opts
 */
export function localEnv(opts = {}) {
  const openai = opts.openai !== false
  const stripe = opts.stripe === true
  return {
    NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${FAKE_SUPABASE_PORT}`,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local_test',
    SUPABASE_SECRET_KEY: 'sb_secret_local_test',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    OPENAI_API_KEY: openai ? 'local-test-openai-key' : '',
    OPENAI_BASE_URL: openai ? `http://127.0.0.1:${FAKE_OPENAI_PORT}/v1` : '',
    RESEND_API_KEY: '',
    RESEND_FROM_EMAIL: '',
    CRON_SECRET: 'local-test-cron-secret',
    // Crons read the Federal Register through the fake, never the live API.
    FEDERAL_REGISTER_API_BASE: `http://127.0.0.1:${FAKE_SUPABASE_PORT}/__federal-register`,
    NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${APP_PORT}`,
    NEXT_PUBLIC_CONTACT_EMAIL: '',
    STRIPE_SECRET_KEY: stripe ? 'sk_test_local_fake_not_a_real_key' : '',
    STRIPE_WEBHOOK_SECRET: stripe ? 'whsec_local_test_fake' : '',
    STRIPE_PRICE_ID_MONTHLY: stripe ? 'price_local_test_monthly' : '',
    STRIPE_PRICE_ID_YEARLY: stripe ? 'price_local_test_yearly' : '',
    STRIPE_API_BASE: stripe ? 'http://127.0.0.1:54419' : '',
    STRIPE_ALLOW_LIVE: '',
    FARMREGS_PRICE_MONTHLY: '',
    FARMREGS_PRICE_YEARLY: '',
    NEXT_TELEMETRY_DISABLED: '1',
  }
}

/** Refuse to run if a real env file exists, so local tests can never pick up live keys. */
export function assertNoRealEnvFiles(root) {
  const found = fs
    .readdirSync(root)
    .filter(f => f.startsWith('.env') && f !== '.env.example' && f !== '.env.test.example')
    .filter(f => fs.statSync(path.join(root, f)).isFile())
  if (found.length) {
    console.error(
      `[dev:local] Refusing to start: found ${found.join(', ')} in the project folder. ` +
        'Local test runs must not see real keys. Move those files out of the folder first.'
    )
    process.exit(2)
  }
}
