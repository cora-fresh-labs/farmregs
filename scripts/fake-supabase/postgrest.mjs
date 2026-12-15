// A tiny in-memory PostgREST subset for local tests only.
// Supports exactly what FarmRegs calls through supabase-js:
// select (with one level of embedded resource), eq, neq, gt, gte, lt, lte,
// like, ilike, is, in, or(...), order, limit, offset, count=exact,
// insert (single or bulk, upsert on_conflict), update, delete,
// and the single / maybeSingle Accept header.
// Never shipped in the Next.js bundle: it lives in scripts/ only.

import { randomUUID } from 'node:crypto'

/** Tables, primary keys, unique columns, defaults and foreign keys the fake knows about. */
export const SCHEMA = {
  farm_profiles: {
    unique: ['email'],
    defaults: () => ({ plan: 'free', country: 'US', user_id: null, market_id: null, commodity: null, created_at: now() }),
  },
  farm_documents: { defaults: () => ({ status: 'active', created_at: now() }) },
  farm_alerts: { defaults: () => ({ status: 'unread', regulation_id: null, due_date: null, created_at: now() }) },
  farm_regulations: { defaults: () => ({ severity: 'info', country: 'US', created_at: now() }) },
  fr_states: { unique: ['abbr'], defaults: () => ({ created_at: now(), updated_at: now() }) },
  fr_markets: {
    defaults: () => ({ created_at: now(), updated_at: now() }),
    fks: { fr_states: 'state_id' },
  },
  fr_checklist_items: { defaults: () => ({ is_checked: false, checked_at: null, created_at: now(), updated_at: now() }) },
  fr_regulation_updates: {
    defaults: () => ({ detected_at: now(), severity: 'info', state_id: null, market_id: null, effective_date: null }),
    fks: { fr_states: 'state_id', fr_markets: 'market_id' },
  },
  farm_subscriptions: { unique: ['farm_id'], defaults: () => ({ cancel_at_period_end: false, updated_at: now() }) },
  processed_stripe_events: { pk: 'event_id', unique: ['event_id'], defaults: () => ({ processed_at: now() }) },
}

function now() {
  return new Date().toISOString()
}

export class PgError extends Error {
  constructor(status, code, message, details = null) {
    super(message)
    this.status = status
    this.body = { code, message, details, hint: null }
  }
}

// ---------- parsing ----------

/** Split on commas that are not inside parentheses. */
function splitTop(str) {
  const out = []
  let depth = 0
  let cur = ''
  for (const ch of str) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  if (cur.trim() !== '') out.push(cur)
  return out.map(s => s.trim()).filter(Boolean)
}

/** "id, name, fr_states!inner(abbr, name)" -> { cols: ['id','name'] | null (all), embeds: [{table, inner, cols}] } */
export function parseSelect(select) {
  if (!select) return { cols: null, embeds: [] }
  const parts = splitTop(select)
  const cols = []
  const embeds = []
  let star = false
  for (const p of parts) {
    const m = p.match(/^(?:(\w+):)?(\w+)(!inner)?\((.*)\)$/)
    if (m) {
      embeds.push({ alias: m[1] || m[2], table: m[2], inner: !!m[3], select: m[4] })
    } else if (p === '*') star = true
    else cols.push(p.split('::')[0])
  }
  return { cols: star ? null : cols, embeds }
}

function decodeValue(v) {
  if (v === 'null') return null
  if (v === 'true') return true
  if (v === 'false') return false
  return v
}

function likeToRegex(pattern, insensitive) {
  let out = ''
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]
    if (ch === '\\' && i + 1 < pattern.length) {
      out += pattern[++i].replace(/[.+?^${}()|[\]\\*]/g, '\\$&')
    } else if (ch === '%' || ch === '*') out += '.*'
    else if (ch === '_') out += '.'
    else out += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${out}$`, insensitive ? 'is' : 's')
}

function cmp(a, b) {
  if (a === b) return 0
  if (a === null || a === undefined) return 1
  if (b === null || b === undefined) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a) < String(b) ? -1 : 1
}

function eqLoose(a, b) {
  if (a === null || a === undefined) return b === null
  if (typeof a === 'boolean') return String(a) === String(b)
  if (typeof a === 'number') return a === Number(b)
  return String(a) === String(b)
}

/** One condition like "eq.CA", "ilike.%foo%", "in.(a,b)", "is.null", "not.is.null". */
function makePredicate(column, expr) {
  let negate = false
  if (expr.startsWith('not.')) {
    negate = true
    expr = expr.slice(4)
  }
  const dot = expr.indexOf('.')
  const op = expr.slice(0, dot)
  const raw = expr.slice(dot + 1)
  let fn
  switch (op) {
    case 'eq': fn = v => eqLoose(v, decodeValue(raw)); break
    case 'neq': fn = v => !eqLoose(v, decodeValue(raw)); break
    case 'gt': fn = v => v !== null && v !== undefined && cmp(v, raw) > 0; break
    case 'gte': fn = v => v !== null && v !== undefined && cmp(v, raw) >= 0; break
    case 'lt': fn = v => v !== null && v !== undefined && cmp(v, raw) < 0; break
    case 'lte': fn = v => v !== null && v !== undefined && cmp(v, raw) <= 0; break
    case 'like': { const re = likeToRegex(raw, false); fn = v => v != null && re.test(String(v)); break }
    case 'ilike': { const re = likeToRegex(raw, true); fn = v => v != null && re.test(String(v)); break }
    case 'is': fn = v => (raw === 'null' ? v === null || v === undefined : String(v) === raw); break
    case 'in': {
      const list = splitTop(raw.replace(/^\(/, '').replace(/\)$/, '')).map(x => x.replace(/^"(.*)"$/, '$1'))
      fn = v => list.some(x => eqLoose(v, x))
      break
    }
    case 'cs': {
      const list = raw.replace(/^\{/, '').replace(/\}$/, '').split(',').filter(Boolean)
      fn = v => Array.isArray(v) && list.every(x => v.includes(x))
      break
    }
    default:
      throw new PgError(400, 'PGRST100', `fake: unsupported operator ${op}`)
  }
  return row => (negate ? !fn(row[column]) : fn(row[column]))
}

/** "(name.ilike.%a%,county.ilike.%a%)" */
function makeOr(expr) {
  const inner = expr.replace(/^\(/, '').replace(/\)$/, '')
  const preds = splitTop(inner).map(part => {
    const dot = part.indexOf('.')
    return makePredicate(part.slice(0, dot), part.slice(dot + 1))
  })
  return row => preds.some(p => p(row))
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])

export function parseQuery(searchParams) {
  const filters = []
  for (const [key, value] of searchParams.entries()) {
    if (RESERVED.has(key)) continue
    if (key === 'or') filters.push(makeOr(value))
    else if (key.includes('.')) continue // filters on embedded resources are not used by the app
    else filters.push(makePredicate(key, value))
  }
  const order = (searchParams.get('order') || '')
    .split(',')
    .filter(Boolean)
    .map(o => {
      const [col, dir = 'asc', nulls] = o.split('.')
      const desc = dir === 'desc'
      // PostgreSQL default: NULLS LAST for asc, NULLS FIRST for desc
      const nullsFirst = nulls === 'nullsfirst' ? true : nulls === 'nullslast' ? false : desc
      return { col, desc, nullsFirst }
    })
  const limit = searchParams.has('limit') ? Number(searchParams.get('limit')) : null
  const offset = searchParams.has('offset') ? Number(searchParams.get('offset')) : 0
  return { filters, order, limit, offset, select: parseSelect(searchParams.get('select')) }
}

// ---------- store ----------

export class Store {
  constructor(seedFn) {
    this.seedFn = seedFn
    this.reset()
  }

  reset() {
    this.tables = {}
    for (const t of Object.keys(SCHEMA)) this.tables[t] = []
    if (this.seedFn) {
      const seed = this.seedFn()
      for (const [t, rows] of Object.entries(seed)) {
        for (const r of rows) this.insertRow(t, r)
      }
    }
  }

  table(name) {
    if (!SCHEMA[name]) throw new PgError(404, '42P01', `relation "public.${name}" does not exist`)
    return this.tables[name]
  }

  insertRow(name, input, { upsertOn = null } = {}) {
    const rows = this.table(name)
    const spec = SCHEMA[name]
    const pk = spec.pk || 'id'
    const row = { ...(spec.defaults ? spec.defaults() : {}), ...input }
    if (pk === 'id' && !row.id) row.id = randomUUID()
    if (upsertOn) {
      const existing = rows.find(r => upsertOn.every(c => eqLoose(r[c], row[c])))
      if (existing) {
        Object.assign(existing, input)
        return existing
      }
    }
    for (const col of spec.unique || []) {
      if (row[col] != null && rows.some(r => eqLoose(r[col], row[col]))) {
        throw new PgError(409, '23505', `duplicate key value violates unique constraint "${name}_${col}_key"`)
      }
    }
    rows.push(row)
    return row
  }

  embed(row, embeds) {
    const out = { ...row }
    for (const e of embeds) {
      const fkCol = SCHEMA[row.__table]?.fks?.[e.table] || `${e.table.replace(/^fr_/, '').replace(/s$/, '')}_id`
      const target = this.table(e.table).find(r => eqLoose(r.id, row[fkCol])) || null
      if (!target && e.inner) return null
      const sel = parseSelect(e.select)
      out[e.alias] = target ? project(target, sel.cols) : null
    }
    return out
  }

  query(name, q) {
    let rows = this.table(name).filter(r => q.filters.every(f => f(r)))
    if (q.order.length) {
      rows = [...rows].sort((a, b) => {
        for (const o of q.order) {
          const av = a[o.col]
          const bv = b[o.col]
          const aNull = av === null || av === undefined
          const bNull = bv === null || bv === undefined
          if (aNull || bNull) {
            if (aNull && bNull) continue
            return aNull ? (o.nullsFirst ? -1 : 1) : o.nullsFirst ? 1 : -1
          }
          const c = cmp(av, bv)
          if (c !== 0) return o.desc ? -c : c
        }
        return 0
      })
    }
    return rows
  }
}

export function project(row, cols) {
  if (!cols) {
    const { __table, ...rest } = row
    void __table
    return rest
  }
  const out = {}
  for (const c of cols) out[c] = row[c] ?? null
  return out
}

/**
 * Handle one /rest/v1/<table> request. Returns { status, headers, body }.
 */
export function handleRest(store, { method, table, searchParams, headers, body }) {
  const accept = headers['accept'] || ''
  const prefer = headers['prefer'] || ''
  const wantsObject = accept.includes('application/vnd.pgrst.object+json')
  const returnRep = prefer.includes('return=representation')
  const countExact = prefer.includes('count=exact')
  const q = parseQuery(searchParams)

  const shape = rows => {
    let out = rows.map(r => store.embed({ ...r, __table: table }, q.select.embeds)).filter(Boolean)
    out = out.map(r => {
      const projected = project(r, q.select.cols)
      for (const e of q.select.embeds) projected[e.alias] = r[e.alias]
      return projected
    })
    return out
  }

  const single = (rows, status = 200) => {
    if (!wantsObject) return { status, body: rows }
    if (rows.length !== 1) {
      throw new PgError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned', `The result contains ${rows.length} rows`)
    }
    return { status, body: rows[0] }
  }

  if (method === 'GET' || method === 'HEAD') {
    let rows = shape(store.query(table, q))
    const total = rows.length
    rows = rows.slice(q.offset, q.limit != null ? q.offset + q.limit : undefined)
    const res = single(rows)
    res.headers = {}
    const end = rows.length ? q.offset + rows.length - 1 : q.offset
    res.headers['content-range'] = `${rows.length ? `${q.offset}-${end}` : '*'}/${countExact ? total : '*'}`
    if (method === 'HEAD') res.body = null
    return res
  }

  if (method === 'POST') {
    const list = Array.isArray(body) ? body : [body]
    const onConflict = searchParams.get('on_conflict')
    const upsert = prefer.includes('resolution=merge-duplicates')
    const inserted = list.map(r => store.insertRow(table, r, { upsertOn: upsert ? (onConflict || 'id').split(',') : null }))
    if (!returnRep) return { status: 201, body: null }
    return single(shape(inserted), 201)
  }

  if (method === 'PATCH') {
    const rows = store.query(table, q)
    for (const r of rows) Object.assign(r, body)
    if (!returnRep) return { status: 204, body: null }
    return single(shape(rows))
  }

  if (method === 'DELETE') {
    const all = store.table(table)
    const doomed = store.query(table, q)
    for (const d of doomed) all.splice(all.indexOf(d), 1)
    if (!returnRep) return { status: 204, body: null }
    return single(shape(doomed))
  }

  throw new PgError(405, 'PGRST000', `fake: method ${method} not supported`)
}
