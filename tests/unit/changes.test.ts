import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { spawn, type ChildProcess } from 'node:child_process'
import { NextRequest } from 'next/server'
import { clearEnv } from './helpers'

// The sync's OpenAI step is replaced; everything else runs for real against the fake.
const ai = vi.hoisted(() => ({ severity: 'info' as string }))
vi.mock('@/lib/cron-helpers', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/cron-helpers')>()
  return {
    ...actual,
    summarizeChange: async (title: string) => ({ summary: `Test data: summary of ${title}`, severity: ai.severity, change_type: 'amendment' }),
  }
})

import { GET as changesGET } from '@/app/api/changes/route'
import { GET as rssGET } from '@/app/changes/rss.xml/route'
import { getSupabaseAdmin } from '@/lib/supabase'
import {
  listChanges,
  parseChangeFilters,
  cleanSearch,
  describeCron,
  describeSchedule,
  filtersToQuery,
  PAGE_SIZE,
} from '@/lib/changes'
import { runFederalRegisterSync, federalRegisterSearchUrl } from '@/lib/federal-register-sync'

const PORT = 54437
const BASE = `http://127.0.0.1:${PORT}`
let child: ChildProcess

beforeAll(async () => {
  child = spawn(process.execPath, ['scripts/fake-supabase/server.mjs'], {
    env: { ...process.env, FAKE_SUPABASE_PORT: String(PORT) },
    stdio: 'ignore',
  })
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${BASE}/__test/health`, { signal: AbortSignal.timeout(500) })).ok) return
    } catch {
      // not up yet
    }
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('fake supabase did not start')
}, 15000)

afterAll(() => {
  child?.kill('SIGTERM')
})

function env() {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_local_test')
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://farmregs.example')
  vi.stubEnv('FEDERAL_REGISTER_API_BASE', `${BASE}/__federal-register`)
}

beforeEach(async () => {
  clearEnv()
  env()
  ai.severity = 'info'
  await fetch(`${BASE}/__test/reset`, { method: 'POST' })
})

async function rows(table: string) {
  return (await (await fetch(`${BASE}/__test/rows/${table}`)).json()) as Record<string, unknown>[]
}

describe('filters', () => {
  it('parses known values and drops unknown ones', () => {
    expect(parseChangeFilters(new URLSearchParams('state=ca&severity=critical&source=USDA&q=water&page=3'))).toEqual({
      state: 'CA', severity: 'critical', source: 'USDA', q: 'water', page: 3,
    })
    expect(parseChangeFilters(new URLSearchParams('state=california1&severity=huge&source=NASA&page=-2'))).toEqual({
      state: null, severity: null, source: null, q: null, page: 1,
    })
    expect(parseChangeFilters({ page: '9999' }).page).toBe(50)
  })

  it('strips characters that would break a PostgREST or() filter', () => {
    expect(cleanSearch('water),id.eq.1,(title')).toBe('water id.eq.1 title')
    expect(cleanSearch('  %_*  ')).toBeNull()
  })

  it('builds links without empty values', () => {
    expect(filtersToQuery({ state: 'CA', severity: null, q: 'farm stand', page: 2 })).toBe('?state=CA&q=farm+stand&page=2')
    expect(filtersToQuery({ page: 1 })).toBe('')
  })
})

describe('schedule from vercel.json', () => {
  it('describes simple crons in UTC', () => {
    expect(describeCron('0 6 * * *')).toBe('daily at 06:00 UTC')
    expect(describeCron('30 9 * * 1')).toBe('Mondays at 09:30 UTC')
    expect(describeCron('*/5 * * * *')).toBeNull()
  })

  it('reads the real vercel.json', () => {
    expect(describeSchedule()).toBe(
      'The checks run: USDA daily at 06:00 UTC; FDA daily at 07:00 UTC; EPA daily at 08:00 UTC; state Mondays at 09:00 UTC.'
    )
  })
})

describe('listChanges against the fake', () => {
  it('lists newest first, 20 a page, with a next-page flag', async () => {
    const p1 = await listChanges(getSupabaseAdmin(), parseChangeFilters({}))
    expect(p1.items).toHaveLength(PAGE_SIZE)
    expect(p1.hasMore).toBe(true)
    const dates = p1.items.map(i => i.detected_at!)
    expect([...dates].sort().reverse()).toEqual(dates)
    expect(p1.items.every(i => i.title.startsWith('Test data:'))).toBe(true)
    const p2 = await listChanges(getSupabaseAdmin(), parseChangeFilters({ page: '2' }))
    expect(p2.items).toHaveLength(4)
    expect(p2.hasMore).toBe(false)
  })

  it('filters by state and severity, and links state and market', async () => {
    const p = await listChanges(getSupabaseAdmin(), parseChangeFilters({ state: 'CA', severity: 'critical' }))
    expect(p.items).toHaveLength(2)
    expect(p.items.every(i => i.severity === 'critical' && i.state?.abbr === 'CA')).toBe(true)
    expect(p.items.find(i => i.market)?.market).toEqual({ slug: 'sacramento-county', name: 'Test data: Sacramento County', state_abbr: 'CA' })
  })

  it('filters by source and search', async () => {
    const usda = await listChanges(getSupabaseAdmin(), parseChangeFilters({ source: 'USDA' }))
    expect(usda.items.length).toBe(6)
    expect(usda.items.every(i => i.source === 'USDA')).toBe(true)
    const state = await listChanges(getSupabaseAdmin(), parseChangeFilters({ source: 'state' }))
    expect(state.items.every(i => i.source === 'state_ag_dept')).toBe(true)
    const q = await listChanges(getSupabaseAdmin(), parseChangeFilters({ q: 'change number 12' }))
    expect(q.items.map(i => i.title)).toEqual(['Test data: sample USDA change number 12'])
  })

  it('returns nothing for an unknown state rather than everything', async () => {
    const p = await listChanges(getSupabaseAdmin(), parseChangeFilters({ state: 'ZZ' }))
    expect(p.items).toEqual([])
  })
})

describe('/api/changes and RSS', () => {
  it('serves JSON with a short shared cache', async () => {
    const res = await changesGET(new NextRequest('http://127.0.0.1:3417/api/changes?severity=warning'))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
    const body = await res.json()
    expect(body.items.every((i: { severity: string }) => i.severity === 'warning')).toBe(true)
  })

  it('answers 503 not_configured without Supabase env', async () => {
    clearEnv()
    const res = await changesGET(new NextRequest('http://127.0.0.1:3417/api/changes'))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'not_configured', missing: ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY'] })
  })

  it('builds RSS only from stored rows, with escaping', async () => {
    await fetch(`${BASE}/__test/rows/fr_regulation_updates`, { method: 'DELETE' })
    await fetch(`${BASE}/__test/rows/fr_regulation_updates`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Test data: rule about <pesticides> & "water"',
        summary: 'Test data: summary',
        severity: 'warning',
        change_type: 'new_rule',
        source: 'EPA',
        source_url: 'https://example.com/test-data/a?b=1&c=2',
        detected_at: '2026-12-01T00:00:00Z',
      }),
    })
    const res = await rssGET(new Request('http://127.0.0.1:3417/changes/rss.xml'))
    expect(res.headers.get('content-type')).toContain('application/rss+xml')
    const text = await res.text()
    expect(text.match(/<item>/g)).toHaveLength(1)
    expect(text).toContain('<title>Test data: rule about &lt;pesticides&gt; &amp; &quot;water&quot;</title>')
    expect(text).toContain('<link>https://example.com/test-data/a?b=1&amp;c=2</link>')
    expect(text).toContain('AI-written summary, check the source.')
    expect(text).toContain('<link>https://farmregs.example/changes</link>')
  })

  it('RSS with no rows is a valid empty channel', async () => {
    await fetch(`${BASE}/__test/rows/fr_regulation_updates`, { method: 'DELETE' })
    const text = await (await rssGET(new Request('http://127.0.0.1:3417/changes/rss.xml'))).text()
    expect(text).toContain('<channel>')
    expect(text).not.toContain('<item>')
  })
})

describe('cron sync mapping', () => {
  it('asks the Federal Register for effective_on and stores it, not the publication date', async () => {
    expect(federalRegisterSearchUrl('x', { perPage: 5 })).toContain('fields%5B%5D=effective_on')
    await fetch(`${BASE}/__test/rows/fr_regulation_updates`, { method: 'DELETE' })
    const r = await runFederalRegisterSync({ source: 'FDA', terms: ['produce safety'], perPage: 5, alerts: 'none' })
    expect(r).toMatchObject({ found: 1, inserted: 1, skipped: 0 })
    const [row] = await rows('fr_regulation_updates')
    const today = new Date().toISOString().slice(0, 10)
    expect(row).toMatchObject({ source: 'FDA', change_type: 'amendment', severity: 'info' })
    expect(row.title).toMatch(/^Test data:/)
    expect(row.summary).toMatch(/^Test data:/)
    expect(row.source_url).toMatch(/^https:\/\/example\.com\/test-data\//)
    expect(row.effective_date).not.toBe(today)
    expect(row.effective_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('skips documents already stored, so a rerun adds nothing', async () => {
    await fetch(`${BASE}/__test/rows/fr_regulation_updates`, { method: 'DELETE' })
    await runFederalRegisterSync({ source: 'EPA', terms: ['pesticide', 'water'], perPage: 5, alerts: 'none' })
    const again = await runFederalRegisterSync({ source: 'EPA', terms: ['pesticide', 'water'], perPage: 5, alerts: 'none' })
    expect(again).toMatchObject({ found: 2, inserted: 0, skipped: 2 })
    expect(await rows('fr_regulation_updates')).toHaveLength(2)
  })

  it('state matches link the row and alert farms that store the full state name', async () => {
    ai.severity = 'critical'
    await fetch(`${BASE}/__test/rows/farm_profiles`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify([
        { id: '99999999-0000-4000-8000-0000000000a1', email: 'a@example.com', farm_name: 'Test data: Iowa farm', state: 'Test data: Iowa', country: 'US' },
        { id: '99999999-0000-4000-8000-0000000000a2', email: 'b@example.com', farm_name: 'Test data: Texas farm', state: 'Test data: Texas', country: 'US' },
      ]),
    })
    const r = await runFederalRegisterSync({ source: 'state_ag_dept', terms: ['Test data: Iowa produce'], perPage: 10, matchStates: true, alerts: 'matched_state' })
    expect(r).toMatchObject({ inserted: 1, alertsCreated: 1 })
    const alerts = await rows('farm_alerts')
    expect(alerts.map(a => a.farm_id)).toEqual(['99999999-0000-4000-8000-0000000000a1'])
    const stored = (await rows('fr_regulation_updates')).find(u => String(u.title).includes('Iowa produce'))
    expect(stored?.state_id).toBe('22222222-2222-4222-8222-222222222222')
  })

  it('USDA critical changes alert every US farm (the old code matched a state called "ALL")', async () => {
    ai.severity = 'critical'
    await fetch(`${BASE}/__test/rows/farm_profiles`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify([
        { id: '99999999-0000-4000-8000-0000000000b1', email: 'c@example.com', farm_name: 'Test data: US farm', state: 'Test data: Iowa', country: 'US' },
        { id: '99999999-0000-4000-8000-0000000000b2', email: 'd@example.com', farm_name: 'Test data: AU farm', state: 'Victoria', country: 'AU' },
      ]),
    })
    const r = await runFederalRegisterSync({ source: 'USDA', terms: ['organic'], perPage: 5, alerts: 'all_us_farms' })
    expect(r.alertsCreated).toBe(1)
    expect((await rows('farm_alerts')).map(a => a.farm_id)).toEqual(['99999999-0000-4000-8000-0000000000b1'])
  })
})
