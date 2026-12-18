import { describe, it, expect, vi, beforeEach } from 'vitest'
import { clearEnv } from './helpers'
import { GET as states } from '@/app/api/states/route'
import { GET as stateDetail } from '@/app/api/states/[abbr]/route'
import { GET as market } from '@/app/api/markets/[id]/route'
import { GET as dashboard } from '@/app/api/dashboard/route'
import { POST as signup } from '@/app/api/signup/route'
import { POST as chat } from '@/app/api/chat/route'
import { POST as notify } from '@/app/api/notify/route'
import { POST as documents } from '@/app/api/documents/route'
import { GET as checklistGet, PATCH as checklistPatch } from '@/app/api/checklist/route'
import { POST as checklistGenerate } from '@/app/api/checklist/generate/route'
import { POST as pin } from '@/app/api/profile/pin-market/route'

beforeEach(() => {
  clearEnv()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

function json(body: unknown): Request {
  return new Request('http://localhost/api/x', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function expect503(res: Response, missing: string[]) {
  expect(res.status).toBe(503)
  const body = await res.json()
  expect(body).toEqual({ error: 'not_configured', missing })
  expect(JSON.stringify(body)).not.toMatch(/stack|at .*\.ts/)
}

const ADMIN = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY']
const PUBLIC = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY']

describe('503 not_configured shape with no env', () => {
  it('public read routes', async () => {
    await expect503(await states(), ADMIN)
    await expect503(await stateDetail(new Request('http://localhost'), { params: Promise.resolve({ abbr: 'ca' }) }), ADMIN)
    await expect503(await market(new Request('http://localhost'), { params: Promise.resolve({ id: 'x' }) }), ADMIN)
  })

  it('signed-in routes report the session env first', async () => {
    await expect503(await dashboard(), PUBLIC)
    await expect503(await chat(json({ messages: [] }) as never), PUBLIC)
    await expect503(await notify(json({}) as never), PUBLIC)
    await expect503(await documents(json({}) as never), PUBLIC)
    await expect503(await checklistGet(), PUBLIC)
    await expect503(await checklistPatch(json({ id: 'x', is_checked: true }) as never), PUBLIC)
    await expect503(await checklistGenerate(), PUBLIC)
    await expect503(await pin(json({ market_id: 'x' }) as never), PUBLIC)
  })

  it('signup reports the admin env', async () => {
    const res = await signup(json({ email: 'a@b.co', farm_name: 'x', state: 'Iowa', farm_type: ['dairy'] }) as never)
    await expect503(res, ADMIN)
  })

  it('signup still validates input before touching services', async () => {
    const res = await signup(json({ email: 'a@b.co' }) as never)
    expect(res.status).toBe(400)
  })
})
