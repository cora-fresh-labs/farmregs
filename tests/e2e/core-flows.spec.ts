import { test, expect, resetFake, rows, newFarmer, signUp, signUpAndSignIn, shot, FAKE_STRIPE, FAKE_SUPABASE } from './helpers'

test.beforeEach(async ({ request }) => {
  await resetFake(request)
})

test('a. map loads and a state click opens that state', async ({ page }) => {
  await page.goto('/regulations')
  const ca = page.locator('path[data-state="CA"]')
  await expect(ca).toBeVisible()
  await shot(page, '01-map')
  await ca.click()
  await page.waitForURL('**/regulations/ca')
  await expect(page.getByRole('heading', { level: 1, name: 'Test data: California' })).toBeVisible()
})

test('b. market lookup: state, then market, then regulation sections', async ({ page }) => {
  await page.goto('/regulations/ca')
  await expect(page.getByRole('heading', { level: 1, name: 'Test data: California' })).toBeVisible()
  await page.getByRole('link', { name: 'Test data: Sacramento County' }).click()
  await page.waitForURL('**/regulations/ca/sacramento-county')
  await expect(page.getByRole('heading', { level: 1, name: 'Test data: Sacramento County' })).toBeVisible()
  for (const section of ['FSMA Produce Safety', 'Permits & Licensing', 'Cottage Food', 'Tax & Exemptions']) {
    await expect(page.getByRole('heading', { name: section })).toBeVisible()
  }
  await expect(page.getByText('Test data: sample FSMA note for Sacramento County.')).toBeVisible()
  await shot(page, '02-market')
})

test('c. Fairchild chat: ask a question and get a reply', async ({ page, request }) => {
  await signUpAndSignIn(page, request, 'chat')
  await page.getByRole('button', { name: 'Open Fairchild compliance assistant' }).click()
  const input = page.getByPlaceholder('Ask Fairchild anything about your farm...')
  await input.fill('What permits do I need for a farm stand?')
  await input.press('Enter')
  await expect(page.getByText('Test data: this is a canned reply from the local fake OpenAI server.')).toBeVisible()
  await expect(page.getByText('You asked: What permits do I need for a farm stand?')).toBeVisible()
  await shot(page, '03-fairchild-chat')
})

test('d. signup creates a farm profile and shows the check-email step', async ({ page, request }) => {
  const f = newFarmer('signup')
  await signUp(page, f)
  await shot(page, '04-signup-success')
  const profiles = await rows(request, 'farm_profiles')
  const mine = profiles.find(p => p.email === f.email)
  expect(mine, 'farm_profiles row for the new email').toBeTruthy()
  expect(mine).toMatchObject({ farm_name: f.farmName, state: 'California', farm_type: ['specialty_crop'], plan: 'free' })
})

test('e. checklist: pin a market, tick an item, reload, tick persists', async ({ page, request }) => {
  await signUpAndSignIn(page, request, 'checklist')
  await page.goto('/regulations/ca/sacramento-county')
  await page.getByRole('button', { name: 'This is my market' }).click()
  await expect(page.getByRole('link', { name: 'Go to your checklist' })).toBeVisible()

  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'Compliance Checklist' })).toBeVisible()
  const item = page.getByRole('checkbox', { name: /Obtain: Test data: sample vendor permit/ })
  await expect(item).not.toBeChecked()
  const saved = page.waitForResponse(r => r.url().endsWith('/api/checklist') && r.request().method() === 'PATCH')
  await item.check()
  expect((await saved).status()).toBe(200)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Compliance Checklist' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Obtain: Test data: sample vendor permit/ })).toBeChecked()
  await shot(page, '05-checklist-persisted')

  const items = await rows(request, 'fr_checklist_items')
  expect(items.filter(i => i.is_checked).length).toBe(1)
})

test('f. upgrade page shows prices from config and checkout returns a mock Stripe URL', async ({ page, request }) => {
  await signUpAndSignIn(page, request, 'upgrade')
  await page.goto('/upgrade')
  await expect(page.getByTestId('price-monthly')).toContainText('$15')
  await expect(page.getByTestId('price-yearly')).toContainText('$99')
  await expect(page.getByTestId('yearly-saving')).toContainText('Saves $81')
  await expect(page.getByTestId('why-this-price')).toContainText('Forrager costs $97 a year')
  await expect(page.getByText('$49')).toHaveCount(0)
  await expect(page.getByText(/coming soon/i)).toHaveCount(0)
  await shot(page, '07-upgrade-billing-on')

  const posted = page.waitForResponse(r => r.url().endsWith('/api/billing/checkout'))
  await page.getByRole('button', { name: 'Pay $15 a month' }).click()
  expect((await posted).status()).toBe(200)
  // The page follows the URL the route returned: the fake Stripe checkout page.
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:54419\/mock-checkout\/cs_test_/)
  await expect(page.getByRole('heading', { name: /Test data: mock Stripe checkout/ })).toBeVisible()

  const sessions = await (await request.get(`${FAKE_STRIPE}/__test/sessions`)).json()
  const last = sessions[sessions.length - 1]
  expect(last).toMatchObject({ mode: 'subscription', line_items_price: 'price_local_test_monthly' })
  expect(last.client_reference_id).toBeTruthy()
  expect(last.metadata.farm_profile_id).toBe(last.client_reference_id)
})

test('g. what changed: list, filters, links and RSS', async ({ page, request }) => {
  await page.goto('/regulations')
  await page.getByRole('link', { name: 'Changes', exact: true }).click()
  await page.waitForURL('**/changes')
  await expect(page.getByRole('heading', { level: 1, name: 'What changed' })).toBeVisible()
  const items = page.getByTestId('change-item')
  await expect(items).toHaveCount(20)
  await expect(items.first()).toContainText('Test data: sample FDA change number 1')
  await expect(items.first()).toContainText('AI-written summary, check the source.')
  await expect(page.getByRole('link', { name: 'Older changes' })).toBeVisible()
  await shot(page, '09-changes-list')

  await page.getByLabel('State').selectOption('CA')
  await page.getByLabel('Severity').selectOption('critical')
  await page.getByRole('button', { name: 'Filter' }).click()
  await page.waitForURL(/state=CA/)
  await expect(items).toHaveCount(2)
  await expect(page.getByRole('link', { name: 'Test data: Sacramento County' })).toBeVisible()
  await shot(page, '10-changes-filtered')
  await page.getByRole('link', { name: 'Test data: Sacramento County' }).click()
  await page.waitForURL('**/regulations/ca/sacramento-county')

  const rss = await request.get('/changes/rss.xml')
  expect(rss.headers()['content-type']).toContain('application/rss+xml')
  expect((await rss.text()).match(/<item>/g)).toHaveLength(20)
})

test('h. what changed: honest empty state from vercel.json', async ({ page, request }) => {
  await request.delete(`${FAKE_SUPABASE}/__test/rows/fr_regulation_updates`)
  await page.goto('/changes')
  const empty = page.getByTestId('changes-empty')
  await expect(empty).toContainText('No changes recorded yet.')
  await expect(empty).toContainText('USDA daily at 06:00 UTC')
  await expect(empty).toContainText('state Mondays at 09:00 UTC')
  await shot(page, '11-changes-empty')
})

test('i. landing page on a 390px phone: plain copy, free and Pro, links to changes and privacy', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Know which rules apply to')
  await expect(page.getByText('FarmRegs Pro adds, for $15 a month or $99 a year')).toBeVisible()
  await expect(page.getByRole('button', { name: /get my compliance dashboard/i })).toBeVisible()
  for (const claim of ['50+', 'All 50', 'Regulations tracked', 'by text or voice', '90/60/30', 'Instant notifications', 'expires in 10 minutes']) {
    await expect(page.getByText(claim, { exact: false })).toHaveCount(0)
  }
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(390)
  await shot(page, '12-landing-mobile-390')

  await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Privacy' }).click()
  await page.waitForURL('**/privacy')
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible()
  await expect(page.getByText('We do not sell your data.')).toBeVisible()
  // NEXT_PUBLIC_CONTACT_EMAIL is unset in local runs, so no contact section.
  await expect(page.getByTestId('privacy-contact')).toHaveCount(0)
  await shot(page, '13-privacy-mobile-390')
})
