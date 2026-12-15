import { describe, it, expect, vi, beforeEach } from 'vitest'
import { verifyCronAuth } from '@/lib/cron-helpers'
import { clearEnv } from './helpers'
import { GET as usda } from '@/app/api/cron/usda-sync/route'
import { GET as fda } from '@/app/api/cron/fda-sync/route'
import { GET as epa } from '@/app/api/cron/epa-sync/route'
import { GET as stateSync } from '@/app/api/cron/state-sync/route'

const SECRET = 'unit-test-cron-secret'

function req(auth?: string): Request {
  return new Request('http://localhost/api/cron/x', auth ? { headers: { authorization: auth } } : {})
}

describe('verifyCronAuth', () => {
  it('fails closed with 503 when CRON_SECRET is unset or blank', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const env of [{}, { CRON_SECRET: '' }, { CRON_SECRET: '   ' }]) {
      const res = verifyCronAuth(req(`Bearer ${SECRET}`), env)!
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'cron_not_configured' })
    }
  })

  it('returns 401 for a missing or wrong header', async () => {
    const env = { CRON_SECRET: SECRET }
    for (const h of [undefined, 'Bearer nope', SECRET, `bearer ${SECRET}`, `Bearer  ${SECRET}`, `Bearer ${SECRET}x`]) {
      const res = verifyCronAuth(req(h), env)!
      expect(res).not.toBeNull()
      expect(res.status).toBe(401)
    }
  })

  it('passes for the exact Bearer header', () => {
    expect(verifyCronAuth(req(`Bearer ${SECRET}`), { CRON_SECRET: SECRET })).toBeNull()
  })
})

const ROUTES = [
  ['usda-sync', usda],
  ['fda-sync', fda],
  ['epa-sync', epa],
  ['state-sync', stateSync],
] as const

describe.each(ROUTES)('cron route %s', (_name, GET) => {
  beforeEach(() => {
    clearEnv()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('503 cron_not_configured when CRON_SECRET is unset', async () => {
    const res = await GET(req(`Bearer ${SECRET}`) as never)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'cron_not_configured' })
  })

  it('401 with a wrong secret', async () => {
    vi.stubEnv('CRON_SECRET', SECRET)
    const res = await GET(req('Bearer wrong') as never)
    expect(res.status).toBe(401)
  })

  it('right secret gets past auth: 503 not_configured when services are missing', async () => {
    vi.stubEnv('CRON_SECRET', SECRET)
    const res = await GET(req(`Bearer ${SECRET}`) as never)
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.error).toBe('not_configured')
    expect(body.missing).toEqual(['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'OPENAI_API_KEY'])
  })

  it('right secret with services set: 200 (Federal Register stubbed, no network)', async () => {
    vi.stubEnv('CRON_SECRET', SECRET)
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:9')
    vi.stubEnv('SUPABASE_SECRET_KEY', 'unit-test-secret-placeholder')
    vi.stubEnv('OPENAI_API_KEY', 'unit-test')
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      if (!String(url).startsWith('https://www.federalregister.gov/')) throw new Error(`unexpected fetch ${url}`)
      return new Response(JSON.stringify({ results: [] }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const res = await GET(req(`Bearer ${SECRET}`) as never)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.found).toBe(0)
    expect(fetchMock).toHaveBeenCalled()
  })
})
