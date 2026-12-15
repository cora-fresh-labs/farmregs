import type { SupabaseClient } from '@supabase/supabase-js'
import vercelConfig from '@/vercel.json'

/** Reads for the "what changed" feed: the /changes page, /api/changes and the RSS feed. */

export const PAGE_SIZE = 20
export const MAX_PAGE = 50

export const SEVERITIES = ['critical', 'warning', 'info'] as const
export type Severity = (typeof SEVERITIES)[number]

/** Filter value -> stored fr_regulation_updates.source value. */
export const SOURCES = {
  USDA: 'USDA',
  FDA: 'FDA',
  EPA: 'EPA',
  state: 'state_ag_dept',
} as const
export type SourceFilter = keyof typeof SOURCES

export const SOURCE_LABELS: Record<string, string> = {
  USDA: 'USDA, via the Federal Register',
  FDA: 'FDA, via the Federal Register',
  EPA: 'EPA, via the Federal Register',
  state_ag_dept: 'Federal Register, names a state',
}

export const CHANGE_TYPE_LABELS: Record<string, string> = {
  new_rule: 'New rule',
  amendment: 'Amendment',
  repeal: 'Repeal',
  deadline: 'Deadline',
  guidance: 'Guidance',
}

export type ChangeFilters = {
  state: string | null
  severity: Severity | null
  source: SourceFilter | null
  q: string | null
  page: number
}

export type ChangeItem = {
  id: string
  title: string
  summary: string | null
  severity: string | null
  change_type: string | null
  source: string | null
  source_label: string
  source_url: string | null
  detected_at: string | null
  effective_date: string | null
  state: { abbr: string; name: string } | null
  market: { slug: string; name: string; state_abbr: string } | null
}

export type ChangePage = { items: ChangeItem[]; page: number; pageSize: number; hasMore: boolean }

type Params = Record<string, string | string[] | undefined> | URLSearchParams

function get(params: Params, key: string): string | null {
  const v = params instanceof URLSearchParams ? params.get(key) : params[key]
  const s = Array.isArray(v) ? v[0] : v
  return typeof s === 'string' && s.trim() ? s.trim() : null
}

/** Keep search text to letters, digits, spaces and a little punctuation, so it is safe in a PostgREST or() filter. */
export function cleanSearch(q: string | null): string | null {
  if (!q) return null
  const cleaned = q
    .replace(/[^\p{L}\p{N}\s'.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
  return cleaned || null
}

export function parseChangeFilters(params: Params): ChangeFilters {
  const state = get(params, 'state')
  const severity = get(params, 'severity')
  const source = get(params, 'source')
  const page = Number(get(params, 'page') ?? '1')
  return {
    state: state && /^[A-Za-z]{2,3}$/.test(state) ? state.toUpperCase() : null,
    severity: (SEVERITIES as readonly string[]).includes(severity ?? '') ? (severity as Severity) : null,
    source: source && source in SOURCES ? (source as SourceFilter) : null,
    q: cleanSearch(get(params, 'q')),
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1,
  }
}

export function hasFilters(f: ChangeFilters): boolean {
  return !!(f.state || f.severity || f.source || f.q)
}

/** Query string for a filter set, for links. Leaves out empty values and page 1. */
export function filtersToQuery(f: Partial<ChangeFilters>): string {
  const q = new URLSearchParams()
  if (f.state) q.set('state', f.state)
  if (f.severity) q.set('severity', f.severity)
  if (f.source) q.set('source', f.source)
  if (f.q) q.set('q', f.q)
  if (f.page && f.page > 1) q.set('page', String(f.page))
  const s = q.toString()
  return s ? `?${s}` : ''
}

export function isHttpUrl(u: unknown): u is string {
  if (typeof u !== 'string') return false
  try {
    const p = new URL(u)
    return p.protocol === 'https:' || p.protocol === 'http:'
  } catch {
    return false
  }
}

export async function listChanges(admin: SupabaseClient, f: ChangeFilters): Promise<ChangePage> {
  let stateIdFilter: string | null = null
  if (f.state) {
    const { data: st } = await admin.from('fr_states').select('id').eq('abbr', f.state).maybeSingle()
    if (!st) return { items: [], page: f.page, pageSize: PAGE_SIZE, hasMore: false }
    stateIdFilter = st.id as string
  }

  const from = (f.page - 1) * PAGE_SIZE
  let query = admin
    .from('fr_regulation_updates')
    .select('id, title, summary, severity, change_type, source, source_url, detected_at, effective_date, state_id, market_id')
  if (stateIdFilter) query = query.eq('state_id', stateIdFilter)
  if (f.severity) query = query.eq('severity', f.severity)
  if (f.source) query = query.eq('source', SOURCES[f.source])
  if (f.q) query = query.or(`title.ilike.%${f.q}%,summary.ilike.%${f.q}%`)
  const { data, error } = await query
    .order('detected_at', { ascending: false, nullsFirst: false })
    .order('id', { ascending: true })
    .range(from, from + PAGE_SIZE) // one extra row tells us if there is a next page
  if (error) throw new Error(error.message)

  const rows = (data ?? []) as Record<string, unknown>[]
  const hasMore = rows.length > PAGE_SIZE
  const pageRows = rows.slice(0, PAGE_SIZE)

  const stateIds = [...new Set(pageRows.map(r => r.state_id).filter(Boolean) as string[])]
  const marketIds = [...new Set(pageRows.map(r => r.market_id).filter(Boolean) as string[])]
  const markets = new Map<string, { slug: string; name: string; state_id: string }>()
  if (marketIds.length) {
    const { data: ms } = await admin.from('fr_markets').select('id, slug, name, state_id').in('id', marketIds)
    for (const m of ms ?? []) {
      markets.set(m.id, m)
      if (m.state_id && !stateIds.includes(m.state_id)) stateIds.push(m.state_id)
    }
  }
  const states = new Map<string, { abbr: string; name: string }>()
  if (stateIds.length) {
    const { data: ss } = await admin.from('fr_states').select('id, abbr, name').in('id', stateIds)
    for (const s of ss ?? []) states.set(s.id, { abbr: s.abbr, name: s.name })
  }

  const items: ChangeItem[] = pageRows.map(r => {
    const market = r.market_id ? markets.get(r.market_id as string) : undefined
    const marketState = market ? states.get(market.state_id) : undefined
    const source = (r.source as string | null) ?? null
    return {
      id: String(r.id),
      title: String(r.title ?? ''),
      summary: (r.summary as string | null) ?? null,
      severity: (r.severity as string | null) ?? null,
      change_type: (r.change_type as string | null) ?? null,
      source,
      source_label: (source && SOURCE_LABELS[source]) || source || 'Unknown source',
      source_url: isHttpUrl(r.source_url) ? r.source_url : null,
      detected_at: (r.detected_at as string | null) ?? null,
      effective_date: (r.effective_date as string | null) ?? null,
      state: r.state_id ? states.get(r.state_id as string) ?? null : null,
      market: market && marketState ? { slug: market.slug, name: market.name, state_abbr: marketState.abbr } : null,
    }
  })

  return { items, page: f.page, pageSize: PAGE_SIZE, hasMore }
}

export async function listStatesForFilter(admin: SupabaseClient): Promise<{ abbr: string; name: string }[]> {
  const { data } = await admin.from('fr_states').select('abbr, name').order('name')
  return (data ?? []) as { abbr: string; name: string }[]
}

// --- Schedule, read from vercel.json ---

const CRON_NAMES: Record<string, string> = {
  '/api/cron/usda-sync': 'USDA',
  '/api/cron/fda-sync': 'FDA',
  '/api/cron/epa-sync': 'EPA',
  '/api/cron/state-sync': 'state',
}

const DAY_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']

/** "0 6 * * *" -> "daily at 06:00 UTC". Returns null for anything it does not understand. */
export function describeCron(schedule: string): string | null {
  const parts = schedule.trim().split(/\s+/)
  if (parts.length !== 5) return null
  const [min, hour, dom, mon, dow] = parts
  if (!/^\d+$/.test(min) || !/^\d+$/.test(hour) || dom !== '*' || mon !== '*') return null
  const time = `${hour.padStart(2, '0')}:${min.padStart(2, '0')} UTC`
  if (dow === '*') return `daily at ${time}`
  if (/^[0-6]$/.test(dow)) return `${DAY_NAMES[Number(dow)]} at ${time}`
  return null
}

/** One sentence about when the checks run, built from vercel.json. Null if it cannot be read. */
export function describeSchedule(crons: { path: string; schedule: string }[] = vercelConfig.crons ?? []): string | null {
  const parts = crons
    .map(c => {
      const when = describeCron(c.schedule)
      const name = CRON_NAMES[c.path]
      return when && name ? `${name} ${when}` : null
    })
    .filter(Boolean)
  return parts.length ? `The checks run: ${parts.join('; ')}.` : null
}
