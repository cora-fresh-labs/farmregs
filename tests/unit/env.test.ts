import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  getSupabasePublicConfig,
  getSupabaseAdminConfig,
  getOpenAIConfig,
  getResendConfig,
  missingFrom,
  resetEnvWarnings,
} from '@/lib/env'

const URL_ = 'https://example-project.supabase.co'

beforeEach(() => resetEnvWarnings())

describe('getSupabasePublicConfig', () => {
  it('uses the new publishable key name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const r = getSupabasePublicConfig({
      NEXT_PUBLIC_SUPABASE_URL: URL_,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_unit_test',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'legacy-anon-unit-test',
    })
    expect(r).toEqual({ ok: true, value: { url: URL_, key: 'sb_publishable_unit_test' } })
    expect(warn).not.toHaveBeenCalled()
  })

  it('falls back to the legacy anon name with one warning that names the var only', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const src = { NEXT_PUBLIC_SUPABASE_URL: URL_, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'legacy-anon-unit-test' }
    const r1 = getSupabasePublicConfig(src)
    const r2 = getSupabasePublicConfig(src)
    expect(r1).toEqual({ ok: true, value: { url: URL_, key: 'legacy-anon-unit-test' } })
    expect(r2.ok).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
    const msg = String(warn.mock.calls[0][0])
    expect(msg).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY')
    expect(msg).toContain('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
    expect(msg).not.toContain('legacy-anon-unit-test')
  })

  it('reports missing names (new names only) and treats blank as missing', () => {
    expect(getSupabasePublicConfig({})).toEqual({
      ok: false,
      missing: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
    })
    expect(getSupabasePublicConfig({ NEXT_PUBLIC_SUPABASE_URL: '  ', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' })).toEqual({
      ok: false,
      missing: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
    })
  })
})

describe('getSupabaseAdminConfig', () => {
  it('uses the new secret key name', () => {
    const r = getSupabaseAdminConfig({ NEXT_PUBLIC_SUPABASE_URL: URL_, SUPABASE_SECRET_KEY: 'unit-test-secret-placeholder' })
    expect(r).toEqual({ ok: true, value: { url: URL_, key: 'unit-test-secret-placeholder' } })
  })

  it('falls back to SUPABASE_SERVICE_ROLE_KEY with a warning without the value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const r = getSupabaseAdminConfig({ NEXT_PUBLIC_SUPABASE_URL: URL_, SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-unit-test' })
    expect(r).toEqual({ ok: true, value: { url: URL_, key: 'legacy-service-unit-test' } })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('SUPABASE_SERVICE_ROLE_KEY')
    expect(String(warn.mock.calls[0][0])).not.toContain('legacy-service-unit-test')
  })

  it('reports missing names', () => {
    expect(getSupabaseAdminConfig({})).toEqual({ ok: false, missing: ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY'] })
    expect(getSupabaseAdminConfig({ NEXT_PUBLIC_SUPABASE_URL: URL_ })).toEqual({ ok: false, missing: ['SUPABASE_SECRET_KEY'] })
  })
})

describe('other services', () => {
  it('OpenAI needs OPENAI_API_KEY and passes OPENAI_BASE_URL through', () => {
    expect(getOpenAIConfig({})).toEqual({ ok: false, missing: ['OPENAI_API_KEY'] })
    expect(getOpenAIConfig({ OPENAI_API_KEY: 'unit-test', OPENAI_BASE_URL: 'http://127.0.0.1:54418/v1' })).toEqual({
      ok: true,
      value: { apiKey: 'unit-test', baseURL: 'http://127.0.0.1:54418/v1' },
    })
  })

  it('Resend needs RESEND_API_KEY', () => {
    expect(getResendConfig({})).toEqual({ ok: false, missing: ['RESEND_API_KEY'] })
  })

  it('missingFrom merges and de-duplicates', () => {
    expect(missingFrom(getSupabaseAdminConfig({}), getOpenAIConfig({}))).toEqual([
      'NEXT_PUBLIC_SUPABASE_URL',
      'SUPABASE_SECRET_KEY',
      'OPENAI_API_KEY',
    ])
    expect(missingFrom(getOpenAIConfig({ OPENAI_API_KEY: 'x' }))).toBeNull()
  })
})
