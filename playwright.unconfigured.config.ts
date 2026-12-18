import base from './playwright.config'
import { defineConfig } from '@playwright/test'

// Same fakes, but OpenAI and Stripe env left unset (Resend is always unset
// locally). Proves the honest "not available" and "not switched on" states.
export default defineConfig({
  ...base,
  testDir: 'tests/e2e-unconfigured',
  webServer: {
    ...(base.webServer as object),
    command: process.env.E2E_SERVER_CMD || 'node scripts/dev-local.mjs --no-openai --no-stripe',
  },
})
