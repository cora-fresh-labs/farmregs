import { test, expect, resetFake, signUpAndSignIn, shot } from '../e2e/helpers'

test.beforeEach(async ({ request }) => {
  await resetFake(request)
})

test('no OPENAI_API_KEY: Fairchild says it is not available', async ({ page, request }) => {
  await signUpAndSignIn(page, request, 'no-openai')
  await page.getByRole('button', { name: 'Open Fairchild compliance assistant' }).click()
  const input = page.getByPlaceholder('Ask Fairchild anything about your farm...')
  await input.fill('What permits do I need for a farm stand?')
  await input.press('Enter')
  await expect(page.getByText(/Fairchild is not available right now/)).toBeVisible()
  await shot(page, '06-fairchild-not-available')
})

test('no RESEND_API_KEY: signup works and the digest button says email is not set up', async ({ page, request }) => {
  // signUpAndSignIn already proves signup succeeds with Resend unset.
  await signUpAndSignIn(page, request, 'no-resend')
  const res = page.waitForResponse(r => r.url().endsWith('/api/notify'))
  await page.getByRole('button', { name: 'Send compliance digest' }).click()
  const r = await res
  expect(r.status()).toBe(503)
  expect(await r.json()).toMatchObject({ error: 'not_configured', missing: ['RESEND_API_KEY'] })
  await expect(page.getByRole('status').filter({ hasText: 'Email is not set up yet' })).toBeVisible()
})

test('no Stripe env: upgrade page shows prices and says billing is not switched on', async ({ page }) => {
  await page.goto('/upgrade')
  await expect(page.getByTestId('price-monthly')).toContainText('$15')
  await expect(page.getByTestId('price-yearly')).toContainText('$99')
  const button = page.getByRole('button', { name: 'Billing is not switched on yet' })
  await expect(button).toBeVisible()
  await expect(button).toBeDisabled()
  await expect(page.getByText(/coming soon|waitlist/i)).toHaveCount(0)
  await shot(page, '08-upgrade-billing-off')
  const res = await page.request.post('/api/billing/checkout', { data: { interval: 'monthly' } })
  expect(res.status()).toBe(503)
  const body = await res.json()
  expect(body.error).toBe('not_configured')
  expect(body.missing).toEqual(expect.arrayContaining(['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_ID_MONTHLY', 'STRIPE_PRICE_ID_YEARLY']))
})
