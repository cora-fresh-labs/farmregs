import { getSupabaseAdmin } from '@/lib/supabase'
import { NotConfiguredError } from '@/lib/http'
import { getSiteUrl } from '@/lib/env'
import { requestOrigin } from '@/lib/redirect'
import { listChanges, parseChangeFilters, CHANGE_TYPE_LABELS } from '@/lib/changes'

function xml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function rssDate(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toUTCString()
}

// RSS 2.0 feed of the newest regulation changes, built only from stored rows.
export async function GET(req: Request) {
  const site = getSiteUrl() ?? requestOrigin(req)
  try {
    const { items } = await listChanges(getSupabaseAdmin(), parseChangeFilters(new URL(req.url).searchParams))
    const entries = items
      .map(item => {
        const link = item.source_url ?? `${site}/changes`
        const parts = [
          item.severity ? `Severity: ${item.severity}.` : '',
          item.change_type ? `${CHANGE_TYPE_LABELS[item.change_type] ?? item.change_type}.` : '',
          item.summary ? `${item.summary} (AI-written summary, check the source.)` : '',
          item.effective_date ? `Effective: ${item.effective_date}.` : '',
          `Source: ${item.source_label}.`,
        ].filter(Boolean)
        const pub = rssDate(item.detected_at)
        return [
          '    <item>',
          `      <title>${xml(item.title)}</title>`,
          `      <link>${xml(link)}</link>`,
          `      <guid isPermaLink="false">farmregs-change-${xml(item.id)}</guid>`,
          `      <description>${xml(parts.join(' '))}</description>`,
          pub ? `      <pubDate>${pub}</pubDate>` : '',
          '    </item>',
        ]
          .filter(Boolean)
          .join('\n')
      })
      .join('\n')

    const body = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0">',
      '  <channel>',
      '    <title>FarmRegs: what changed</title>',
      `    <link>${xml(site)}/changes</link>`,
      '    <description>Regulation changes FarmRegs found in the Federal Register. Summaries are AI-written; check each source.</description>',
      '    <language>en</language>',
      entries,
      '  </channel>',
      '</rss>',
      '',
    ]
      .filter(line => line !== '')
      .join('\n')

    return new Response(body, {
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    })
  } catch (err) {
    if (err instanceof NotConfiguredError) {
      console.warn(`[farmregs] Not configured: missing env ${err.missing.join(',')}`)
      return new Response('The changes feed is not set up yet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    }
    console.error('[farmregs] changes rss:', err instanceof Error ? err.message : err)
    return new Response('Could not build the feed.', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  }
}
