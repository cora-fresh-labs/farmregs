import Link from 'next/link'
import type { Metadata } from 'next'
import Header from '@/components/Header'
import NotSetUp from '@/components/NotSetUp'
import { getSupabaseAdmin } from '@/lib/supabase'
import { NotConfiguredError } from '@/lib/http'
import {
  listChanges,
  listStatesForFilter,
  parseChangeFilters,
  hasFilters,
  filtersToQuery,
  describeSchedule,
  CHANGE_TYPE_LABELS,
  SEVERITIES,
  SOURCES,
  type ChangeItem,
  type ChangePage,
} from '@/lib/changes'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'What changed | FarmRegs',
  description: 'Regulation changes FarmRegs found in the Federal Register, newest first, with links to each source.',
}

const SEVERITY_STYLE: Record<string, string> = {
  critical: 'bg-red-50 border-red-200 text-red-700',
  warning: 'bg-amber-50 border-amber-200 text-amber-800',
  info: 'bg-blue-50 border-blue-200 text-blue-700',
}

const SEVERITY_LABEL: Record<string, string> = { critical: 'Critical', warning: 'Warning', info: 'Info' }

const SOURCE_FILTER_LABEL: Record<keyof typeof SOURCES, string> = {
  USDA: 'USDA',
  FDA: 'FDA',
  EPA: 'EPA',
  state: 'State related',
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

const label = 'block text-xs font-[family-name:var(--font-mono)] uppercase tracking-wider text-[var(--muted)] mb-1'
const field =
  'w-full rounded-lg border border-[var(--rule)] bg-white px-3 py-2 text-sm text-[var(--ink)] font-[family-name:var(--font-body)]'

function ChangeCard({ item }: { item: ChangeItem }) {
  const detected = formatDate(item.detected_at)
  const effective = formatDate(item.effective_date)
  const sev = item.severity ?? ''
  return (
    <article className="bg-white rounded-xl border border-[var(--rule)] p-5" data-testid="change-item">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        {sev && (
          <span className={`text-xs font-[family-name:var(--font-mono)] px-2 py-0.5 rounded border ${SEVERITY_STYLE[sev] ?? 'bg-[var(--off)] border-[var(--rule)] text-[var(--slate)]'}`}>
            {SEVERITY_LABEL[sev] ?? sev}
          </span>
        )}
        {item.change_type && (
          <span className="text-xs font-[family-name:var(--font-mono)] px-2 py-0.5 rounded border border-[var(--rule)] text-[var(--slate)]">
            {CHANGE_TYPE_LABELS[item.change_type] ?? item.change_type}
          </span>
        )}
        {item.state && (
          <Link href={`/regulations/${item.state.abbr.toLowerCase()}`} className="text-xs text-[var(--ocean)] hover:underline font-[family-name:var(--font-body)]">
            {item.state.name}
          </Link>
        )}
        {item.market && (
          <Link
            href={`/regulations/${item.market.state_abbr.toLowerCase()}/${item.market.slug}`}
            className="text-xs text-[var(--ocean)] hover:underline font-[family-name:var(--font-body)]"
          >
            {item.market.name}
          </Link>
        )}
      </div>

      <h2 className="font-[family-name:var(--font-heading)] text-lg font-semibold text-[var(--navy)] mb-2">{item.title}</h2>

      {item.summary && (
        <div className="mb-3">
          <p className="text-sm text-[var(--ink)] font-[family-name:var(--font-body)]">{item.summary}</p>
          <p className="text-xs text-[var(--muted)] font-[family-name:var(--font-body)] mt-1">AI-written summary, check the source.</p>
        </div>
      )}

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[var(--slate)] font-[family-name:var(--font-body)]">
        <div>
          <dt className="inline">Source: </dt>
          <dd className="inline">
            {item.source_url ? (
              <a href={item.source_url} target="_blank" rel="noopener noreferrer" className="text-[var(--ocean)] hover:underline">
                {item.source_label}
              </a>
            ) : (
              item.source_label
            )}
          </dd>
        </div>
        {detected && (
          <div>
            <dt className="inline">Found: </dt>
            <dd className="inline">{detected}</dd>
          </div>
        )}
        <div>
          <dt className="inline">Effective: </dt>
          <dd className="inline">{effective ?? 'no date listed'}</dd>
        </div>
      </dl>
    </article>
  )
}

export default async function ChangesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseChangeFilters(await searchParams)
  let page: ChangePage
  let states: { abbr: string; name: string }[]
  try {
    const admin = getSupabaseAdmin()
    ;[page, states] = await Promise.all([listChanges(admin, filters), listStatesForFilter(admin)])
  } catch (err) {
    if (err instanceof NotConfiguredError) {
      console.warn(`[farmregs] Not configured: missing env ${err.missing.join(',')}`)
      return (
        <div className="min-h-screen bg-[var(--white)]">
          <Header />
          <NotSetUp what="The changes feed" />
        </div>
      )
    }
    throw err
  }

  const filtered = hasFilters(filters)
  const schedule = describeSchedule()

  return (
    <div className="min-h-screen bg-[var(--white)]">
      <Header />
      <main className="max-w-4xl mx-auto px-6 py-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-[family-name:var(--font-heading)] text-3xl font-semibold text-[var(--navy)] mb-2">What changed</h1>
            <p className="text-[var(--slate)] font-[family-name:var(--font-body)]">
              Regulation changes FarmRegs found in the Federal Register, newest first. Each one links to its source.
            </p>
          </div>
          <a href="/changes/rss.xml" className="text-sm text-[var(--ocean)] hover:underline font-[family-name:var(--font-body)]">
            RSS feed
          </a>
        </div>

        <form method="get" action="/changes" className="grid gap-3 sm:grid-cols-5 items-end bg-[var(--off)] border border-[var(--rule)] rounded-xl p-4 mb-6" role="search">
          <div>
            <label htmlFor="f-state" className={label}>State</label>
            <select id="f-state" name="state" defaultValue={filters.state ?? ''} className={field}>
              <option value="">All states</option>
              {states.map(s => (
                <option key={s.abbr} value={s.abbr}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-severity" className={label}>Severity</label>
            <select id="f-severity" name="severity" defaultValue={filters.severity ?? ''} className={field}>
              <option value="">Any</option>
              {SEVERITIES.map(s => (
                <option key={s} value={s}>{SEVERITY_LABEL[s]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-source" className={label}>Source</label>
            <select id="f-source" name="source" defaultValue={filters.source ?? ''} className={field}>
              <option value="">Any</option>
              {(Object.keys(SOURCES) as (keyof typeof SOURCES)[]).map(s => (
                <option key={s} value={s}>{SOURCE_FILTER_LABEL[s]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-q" className={label}>Search</label>
            <input id="f-q" name="q" type="search" defaultValue={filters.q ?? ''} placeholder="Search words" className={field} />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="flex-1 bg-[var(--navy)] text-white rounded-lg py-2 text-sm font-medium font-[family-name:var(--font-body)]">
              Filter
            </button>
            {filtered && (
              <Link href="/changes" className="flex-1 text-center border border-[var(--rule)] rounded-lg py-2 text-sm text-[var(--slate)] font-[family-name:var(--font-body)]">
                Clear
              </Link>
            )}
          </div>
        </form>

        {page.items.length === 0 ? (
          <div className="text-center py-16 border border-dashed border-[var(--rule)] rounded-xl" data-testid="changes-empty">
            {filtered || page.page > 1 ? (
              <p className="text-[var(--slate)] font-[family-name:var(--font-body)]">No changes match these filters.</p>
            ) : (
              <>
                <p className="text-[var(--navy)] font-semibold font-[family-name:var(--font-body)] mb-2">No changes recorded yet.</p>
                {schedule && <p className="text-sm text-[var(--slate)] font-[family-name:var(--font-body)]">{schedule}</p>}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {page.items.map(item => (
              <ChangeCard key={item.id} item={item} />
            ))}
          </div>
        )}

        {(page.page > 1 || page.hasMore) && (
          <nav aria-label="Pages" className="flex justify-between mt-8 text-sm font-[family-name:var(--font-body)]">
            {page.page > 1 ? (
              <Link href={`/changes${filtersToQuery({ ...filters, page: page.page - 1 })}`} className="text-[var(--ocean)] hover:underline">
                Newer changes
              </Link>
            ) : (
              <span />
            )}
            {page.hasMore && (
              <Link href={`/changes${filtersToQuery({ ...filters, page: page.page + 1 })}`} className="text-[var(--ocean)] hover:underline">
                Older changes
              </Link>
            )}
          </nav>
        )}
      </main>
    </div>
  )
}
