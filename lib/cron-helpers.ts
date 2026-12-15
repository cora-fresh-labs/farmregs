import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { getSupabaseAdmin } from './supabase'
import { getOpenAI, FAIRCHILD_MODEL } from './openai'
import { getOpenAIConfig, getSupabaseAdminConfig, missingFrom } from './env'
import { notConfigured } from './http'

// --- Auth ---

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  if (ab.length !== bb.length) {
    // Still do a compare of equal length so timing does not reveal much.
    timingSafeEqual(ab, ab)
    return false
  }
  return timingSafeEqual(ab, bb)
}

/**
 * Cron auth. Fails closed:
 * - CRON_SECRET unset: 503 { error: "cron_not_configured" }
 * - Authorization header not exactly "Bearer <CRON_SECRET>": 401
 * - otherwise null (allowed)
 * Vercel sends this header itself once CRON_SECRET is set on the project.
 */
export function verifyCronAuth(req: Request, env: Record<string, string | undefined> = process.env): NextResponse | null {
  const secret = env.CRON_SECRET
  if (!secret || secret.trim() === '') {
    console.warn('[farmregs] Cron called but CRON_SECRET is not set; refusing.')
    return NextResponse.json({ error: 'cron_not_configured' }, { status: 503 })
  }
  const auth = req.headers.get('authorization') ?? ''
  if (!safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return null
}

/**
 * Auth first (fail closed), then make sure the services a sync needs are set.
 * Returns a response to send, or null to carry on.
 */
export function cronGuard(req: Request): NextResponse | null {
  const authErr = verifyCronAuth(req)
  if (authErr) return authErr
  const missing = missingFrom(getSupabaseAdminConfig(), getOpenAIConfig())
  if (missing) return notConfigured(missing)
  return null
}

// --- In-Memory Cache ---

type CacheEntry<T> = { data: T; ts: number }
const cache = new Map<string, CacheEntry<unknown>>()

export function getCached<T>(key: string, ttlMs: number): T | null {
  const entry = cache.get(key) as CacheEntry<T> | undefined
  if (entry && Date.now() - entry.ts < ttlMs) return entry.data
  return null
}

export function setCache<T>(key: string, data: T): void {
  cache.set(key, { data, ts: Date.now() })
}

// --- Federal Register ---

/**
 * Base URL for the Federal Register API. Local test runs point this at the
 * fake server (FEDERAL_REGISTER_API_BASE) so no live call is made.
 */
export function federalRegisterBase(env: Record<string, string | undefined> = process.env): string {
  const v = env.FEDERAL_REGISTER_API_BASE?.trim()
  return (v || 'https://www.federalregister.gov').replace(/\/+$/, '')
}

// --- Fetch with Timeout ---

export async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController()
  const id = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { signal: controller.signal })
  } finally {
    clearTimeout(id)
  }
}

// --- AI Summarization ---

export async function summarizeChange(title: string, rawText: string): Promise<{
  summary: string
  severity: string
  change_type: string
}> {
  const completion = await getOpenAI().chat.completions.create({
    model: FAIRCHILD_MODEL,
    messages: [
      {
        role: 'system',
        content: `You analyze agricultural regulation changes. Given a regulation title and text, return a JSON object with:
- "summary": A 1-2 sentence plain-English summary of what changed and who it affects
- "severity": One of "critical", "warning", "info" based on impact to small/medium farmers
- "change_type": One of "new_rule", "amendment", "repeal", "deadline", "guidance"

Return ONLY valid JSON, no markdown.`,
      },
      {
        role: 'user',
        content: `Title: ${title}\n\nText: ${rawText.slice(0, 2000)}`,
      },
    ],
    max_tokens: 300,
    temperature: 0.3,
  })

  try {
    const parsed = JSON.parse(completion.choices[0].message.content || '{}')
    return {
      summary: parsed.summary || title,
      severity: parsed.severity || 'info',
      change_type: parsed.change_type || 'guidance',
    }
  } catch {
    return { summary: title, severity: 'info', change_type: 'guidance' }
  }
}

// --- Insert Regulation Update ---

export async function insertRegulationUpdate(update: {
  state_id?: string | null
  market_id?: string | null
  source: string
  title: string
  summary: string
  change_type: string
  severity: string
  source_url?: string | null
  effective_date?: string | null
}): Promise<void> {
  const { error } = await getSupabaseAdmin().from('fr_regulation_updates').insert([update])
  if (error) {
    console.error('Failed to insert regulation update:', error.message)
  }
}

// --- Create Alert for Affected Farmers ---

export async function createAlertsForState(
  stateAbbr: string,
  title: string,
  description: string,
  severity: string,
): Promise<number> {
  // Find farms in this state
  const admin = getSupabaseAdmin()
  const { data: farms } = await admin
    .from('farm_profiles')
    .select('id')
    .eq('state', stateAbbr)

  if (!farms || farms.length === 0) return 0

  const alerts = farms.map(f => ({
    farm_id: f.id,
    alert_type: 'regulation_change',
    title,
    description,
    action_required: severity === 'critical' ? 'Review immediately' : 'Review when convenient',
    status: 'active',
  }))

  const { error } = await admin.from('farm_alerts').insert(alerts)
  if (error) console.error('Failed to create alerts:', error.message)

  return alerts.length
}
