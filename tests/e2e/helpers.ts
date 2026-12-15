import { test as base, expect, type Page, type APIRequestContext } from '@playwright/test'

export const FAKE_SUPABASE = 'http://127.0.0.1:54417'
export const FAKE_STRIPE = 'http://127.0.0.1:54419'

/**
 * Every test gets a page that may only talk to 127.0.0.1. Any other request is
 * aborted and recorded, and the test fails if one happened.
 */
export const test = base.extend<{ external: string[] }>({
  external: [async ({ context }, use) => {
    const blocked: string[] = []
    await context.route('**/*', route => {
      const url = route.request().url()
      if (/^(https?|wss?):\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url) || url.startsWith('data:') || url.startsWith('blob:')) {
        return route.continue()
      }
      blocked.push(url)
      return route.abort()
    })
    await use(blocked)
    expect(blocked, `external requests were attempted: ${blocked.join(', ')}`).toEqual([])
  }, { auto: true }],
})

export { expect }

export async function resetFake(request: APIRequestContext) {
  const r = await request.post(`${FAKE_SUPABASE}/__test/reset`)
  expect(r.ok()).toBeTruthy()
}

export async function rows(request: APIRequestContext, table: string) {
  const r = await request.get(`${FAKE_SUPABASE}/__test/rows/${table}`)
  expect(r.ok()).toBeTruthy()
  return (await r.json()) as Record<string, unknown>[]
}

export type Farmer = { email: string; farmName: string; name: string; state: string; farmType: string }

export function newFarmer(tag: string): Farmer {
  return {
    email: `test-${tag}-${Date.now()}@example.com`,
    farmName: `Test data: ${tag} farm`,
    name: 'Test data: farmer',
    state: 'California',
    farmType: 'Specialty Crop',
  }
}

/** Fill and submit the landing page signup form. Ends on "Check your email". */
export async function signUp(page: Page, f: Farmer) {
  await page.goto('/')
  await page.getByRole('button', { name: f.farmType, exact: true }).click()
  await page.getByLabel(/^State/).selectOption(f.state)
  await page.getByLabel('Farm Name *').fill(f.farmName)
  await page.getByLabel('Your Name').fill(f.name)
  await page.getByLabel('Email *').fill(f.email)
  await page.getByRole('button', { name: /get my compliance dashboard/i }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
}

/** Follow the magic link the fake Supabase recorded. Ends on the dashboard. */
export async function followMagicLink(page: Page, request: APIRequestContext, email: string) {
  const r = await request.get(`${FAKE_SUPABASE}/__test/magic-link?email=${encodeURIComponent(email)}`)
  expect(r.ok()).toBeTruthy()
  const { url } = await r.json()
  await page.goto(url)
  await page.waitForURL('**/dashboard')
  await expect(page.getByText('Compliance Score')).toBeVisible()
}

export async function signUpAndSignIn(page: Page, request: APIRequestContext, tag: string) {
  const f = newFarmer(tag)
  await signUp(page, f)
  await followMagicLink(page, request, f.email)
  return f
}

export async function shot(page: Page, name: string) {
  await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: true })
}
