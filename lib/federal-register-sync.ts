import { getSupabaseAdmin } from './supabase'
import { federalRegisterBase, fetchWithTimeout, summarizeChange } from './cron-helpers'

/**
 * One shared sync for the four crons. Each reads recent Federal Register
 * documents for a list of search terms, skips any it has already stored
 * (by source_url), asks OpenAI for a short summary, and stores the row in
 * fr_regulation_updates in the shape the /changes feed shows.
 */

export type FederalRegisterDoc = {
  title: string
  abstract: string
  html_url: string
  publication_date: string
  /** The rule's effective date, when the Federal Register lists one. */
  effective_on: string | null
}

const FIELDS = ['title', 'abstract', 'html_url', 'publication_date', 'effective_on']
const RECENT_DAYS = 30

export function federalRegisterSearchUrl(term: string, opts: { agency?: string; perPage: number }): string {
  const q = new URLSearchParams()
  q.set('conditions[term]', term)
  if (opts.agency) q.append('conditions[agencies][]', opts.agency)
  q.set('per_page', String(opts.perPage))
  q.set('order', 'newest')
  for (const f of FIELDS) q.append('fields[]', f)
  return `${federalRegisterBase()}/api/v1/documents.json?${q.toString()}`
}

function isoDate(v: unknown): string | null {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null
}

export async function fetchRecentDocs(
  terms: readonly string[],
  opts: { agency?: string; perPage: number },
  label: string
): Promise<FederalRegisterDoc[]> {
  const cutoff = Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000
  const out: FederalRegisterDoc[] = []
  const seen = new Set<string>()
  for (const term of terms) {
    try {
      const res = await fetchWithTimeout(federalRegisterSearchUrl(term, opts))
      if (!res.ok) continue
      const data = await res.json()
      for (const doc of data.results || []) {
        const published = isoDate(doc.publication_date)
        if (!published || new Date(published).getTime() < cutoff) continue
        if (typeof doc.html_url !== 'string' || typeof doc.title !== 'string') continue
        if (seen.has(doc.html_url)) continue
        seen.add(doc.html_url)
        out.push({
          title: doc.title,
          abstract: typeof doc.abstract === 'string' ? doc.abstract : '',
          html_url: doc.html_url,
          publication_date: published,
          effective_on: isoDate(doc.effective_on),
        })
      }
    } catch (err) {
      console.error(`[farmregs] ${label} fetch failed for "${term}":`, err instanceof Error ? err.message : err)
    }
  }
  return out
}

async function sourceUrlKnown(url: string): Promise<boolean> {
  const { data } = await getSupabaseAdmin()
    .from('fr_regulation_updates')
    .select('id')
    .eq('source_url', url)
    .limit(1)
    .maybeSingle()
  return !!data
}

/** Find a state named in the text. Returns its id, abbreviation and name. */
async function matchState(text: string): Promise<{ id: string; abbr: string; name: string } | null> {
  const { data: states } = await getSupabaseAdmin().from('fr_states').select('id, abbr, name')
  if (!states) return null
  const lower = text.toLowerCase()
  for (const s of states) {
    if (s.name && lower.includes(String(s.name).toLowerCase())) return s
  }
  return null
}

type AlertTarget = { country: string } | { state: { abbr: string; name: string } }

/**
 * Add a regulation_change alert to each matching farm. Farms store their state
 * as the full name from the signup form, so match the name and the abbreviation.
 */
export async function createAlerts(target: AlertTarget, title: string, description: string, severity: string): Promise<number> {
  const admin = getSupabaseAdmin()
  let query = admin.from('farm_profiles').select('id')
  query = 'country' in target ? query.eq('country', target.country) : query.in('state', [target.state.name, target.state.abbr])
  const { data: farms } = await query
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
  if (error) {
    console.error('[farmregs] Failed to create alerts:', error.message)
    return 0
  }
  return alerts.length
}

export type SyncConfig = {
  /** Stored in fr_regulation_updates.source: USDA, FDA, EPA or state_ag_dept. */
  source: string
  terms: readonly string[]
  agency?: string
  perPage: number
  /** Look for a state name in each document and link the row to it. */
  matchStates?: boolean
  /** Who gets an alert for critical and warning changes. */
  alerts: 'none' | 'all_us_farms' | 'matched_state'
}

export type SyncResult = { source: string; found: number; inserted: number; skipped: number; alertsCreated: number }

export async function runFederalRegisterSync(cfg: SyncConfig): Promise<SyncResult> {
  const docs = await fetchRecentDocs(cfg.terms, { agency: cfg.agency, perPage: cfg.perPage }, cfg.source)
  let inserted = 0
  let skipped = 0
  let alertsCreated = 0

  for (const doc of docs) {
    // Already stored on an earlier run: skip it, and skip the OpenAI call.
    if (await sourceUrlKnown(doc.html_url)) {
      skipped++
      continue
    }

    const { summary, severity, change_type } = await summarizeChange(doc.title, doc.abstract)
    const state = cfg.matchStates ? await matchState(`${doc.title} ${doc.abstract}`) : null

    const { error } = await getSupabaseAdmin()
      .from('fr_regulation_updates')
      .insert([
        {
          state_id: state?.id ?? null,
          source: cfg.source,
          title: doc.title,
          summary,
          change_type,
          severity,
          source_url: doc.html_url,
          // Only the date the Federal Register gives as effective. Publication is not effect.
          effective_date: doc.effective_on,
        },
      ])
    if (error) {
      console.error('[farmregs] Failed to insert regulation update:', error.message)
      continue
    }
    inserted++

    if (severity === 'critical' || severity === 'warning') {
      if (cfg.alerts === 'all_us_farms') {
        alertsCreated += await createAlerts({ country: 'US' }, doc.title, summary, severity)
      } else if (cfg.alerts === 'matched_state' && state) {
        alertsCreated += await createAlerts({ state }, doc.title, summary, severity)
      }
    }
  }

  return { source: cfg.source, found: docs.length, inserted, skipped, alertsCreated }
}
