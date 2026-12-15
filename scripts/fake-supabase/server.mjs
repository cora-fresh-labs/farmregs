#!/usr/bin/env node
// Local fake Supabase for FarmRegs tests. Listens on 127.0.0.1 only.
// Implements the PostgREST and auth calls this app makes, nothing more.
// TEST DATA ONLY. Never import this from app/, lib/ or components/.

import http from 'node:http'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { Store, handleRest, PgError } from './postgrest.mjs'
import { seed } from './seed.mjs'

const PORT = Number(process.env.FAKE_SUPABASE_PORT || 54417)
export const PUBLISHABLE_KEY = 'sb_publishable_local_test'
export const SECRET_KEY = 'sb_secret_local_test'

const store = new Store(seed)
const auth = {
  users: new Map(), // email -> user
  pending: [], // { code, email, challenge, method, redirectTo, createdAt }
  links: new Map(), // email -> latest link
  tokens: new Map(), // access token -> email
  refresh: new Map(), // refresh token -> email
}

function b64url(obj) {
  return Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)).toString('base64url')
}

function makeUser(email) {
  if (!auth.users.has(email)) {
    const t = new Date().toISOString()
    auth.users.set(email, {
      id: randomUUID(),
      aud: 'authenticated',
      role: 'authenticated',
      email,
      email_confirmed_at: t,
      confirmed_at: t,
      last_sign_in_at: t,
      created_at: t,
      updated_at: t,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      identities: [],
      is_anonymous: false,
    })
  }
  return auth.users.get(email)
}

function makeSession(email) {
  const user = makeUser(email)
  const iat = Math.floor(Date.now() / 1000)
  const exp = iat + 3600
  // Unsigned look-alike token for the fake only. It carries no secret.
  const accessToken = [
    b64url({ alg: 'HS256', typ: 'JWT' }),
    b64url({ sub: user.id, email, role: 'authenticated', aud: 'authenticated', iat, exp, session_id: randomUUID(), fake: true }),
    b64url('fake-local-signature'),
  ].join('.')
  const refreshToken = randomBytes(16).toString('hex')
  auth.tokens.set(accessToken, email)
  auth.refresh.set(refreshToken, email)
  return { access_token: accessToken, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refreshToken, user }
}

function send(res, status, body, headers = {}) {
  const h = { ...headers }
  let payload = ''
  if (body !== null && body !== undefined) {
    payload = JSON.stringify(body)
    h['content-type'] = h['content-type'] || 'application/json; charset=utf-8'
  }
  res.writeHead(status, h)
  res.end(payload)
}

function cors(req) {
  return {
    'access-control-allow-origin': req.headers.origin || '*',
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': req.headers['access-control-request-headers'] || '*',
    'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS,HEAD',
    'access-control-expose-headers': 'content-range, x-supabase-api-version',
    vary: 'origin',
  }
}

async function readBody(req) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function bearer(req) {
  const h = req.headers.authorization || ''
  return h.startsWith('Bearer ') ? h.slice(7) : null
}

async function handleAuth(req, res, url, body, headers) {
  const path = url.pathname.replace(/^\/auth\/v1/, '')
  if (req.method === 'GET' && path === '/settings') {
    return send(res, 200, { external: { email: true, google: false }, disable_signup: false }, headers)
  }
  if (req.method === 'POST' && path === '/otp') {
    const email = String(body?.email || '').trim().toLowerCase()
    if (!email) return send(res, 400, { code: 400, error_code: 'validation_failed', msg: 'email required' }, headers)
    const code = randomUUID()
    const redirectTo = url.searchParams.get('redirect_to') || 'http://127.0.0.1:3417/auth/callback'
    auth.pending.push({ code, email, challenge: body?.code_challenge || null, method: body?.code_challenge_method || null })
    const sep = redirectTo.includes('?') ? '&' : '?'
    auth.links.set(email, `${redirectTo}${sep}code=${code}`)
    console.log(`[fake-supabase] magic link requested (test only): ${email}`)
    return send(res, 200, {}, headers)
  }
  if (req.method === 'POST' && path === '/token') {
    const grant = url.searchParams.get('grant_type')
    if (grant === 'pkce') {
      const i = auth.pending.findIndex(p => p.code === body?.auth_code)
      if (i === -1) return send(res, 404, { code: 404, error_code: 'flow_state_not_found', msg: 'invalid flow state' }, headers)
      const p = auth.pending[i]
      if (p.challenge) {
        const verifier = String(body?.code_verifier || '')
        const computed = p.method === 'plain' ? verifier : createHash('sha256').update(verifier).digest('base64url')
        if (computed !== p.challenge) {
          return send(res, 400, { code: 400, error_code: 'bad_code_verifier', msg: 'code challenge does not match' }, headers)
        }
      }
      auth.pending.splice(i, 1)
      return send(res, 200, makeSession(p.email), headers)
    }
    if (grant === 'refresh_token') {
      const email = auth.refresh.get(body?.refresh_token)
      if (!email) return send(res, 400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, headers)
      auth.refresh.delete(body.refresh_token)
      return send(res, 200, makeSession(email), headers)
    }
    return send(res, 400, { code: 400, error_code: 'unsupported_grant_type', msg: `fake: grant ${grant} not supported` }, headers)
  }
  if (req.method === 'GET' && path === '/user') {
    const email = auth.tokens.get(bearer(req) || '')
    if (!email) return send(res, 403, { code: 403, error_code: 'bad_jwt', msg: 'invalid JWT' }, headers)
    return send(res, 200, makeUser(email), headers)
  }
  if (req.method === 'POST' && path === '/logout') {
    const tok = bearer(req)
    if (tok) auth.tokens.delete(tok)
    return send(res, 204, null, headers)
  }
  if (req.method === 'GET' && path === '/authorize') {
    res.writeHead(400, { ...headers, 'content-type': 'text/plain' })
    return res.end('Google sign-in is not available in the local fake Supabase.')
  }
  return send(res, 404, { code: 404, msg: `fake: auth path ${path} not implemented` }, headers)
}

async function handleTest(req, res, url, body, headers) {
  const path = url.pathname.replace(/^\/__test/, '')
  if (req.method === 'POST' && path === '/reset') {
    store.reset()
    auth.users.clear(); auth.pending.length = 0; auth.links.clear(); auth.tokens.clear(); auth.refresh.clear()
    return send(res, 200, { ok: true }, headers)
  }
  if (req.method === 'GET' && path === '/magic-link') {
    const email = String(url.searchParams.get('email') || '').toLowerCase()
    const link = auth.links.get(email)
    return link ? send(res, 200, { url: link }, headers) : send(res, 404, { error: 'no link for that email' }, headers)
  }
  const m = path.match(/^\/rows\/(\w+)$/)
  if (m && req.method === 'GET') return send(res, 200, store.table(m[1]), headers)
  if (m && req.method === 'DELETE') {
    store.table(m[1]).length = 0
    return send(res, 200, { ok: true }, headers)
  }
  if (m && req.method === 'POST') {
    const rows = Array.isArray(body) ? body : [body]
    const out = rows.map(r => store.insertRow(m[1], r))
    return send(res, 201, out, headers)
  }
  if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true }, headers)
  return send(res, 404, { error: 'unknown test path' }, headers)
}

const server = http.createServer(async (req, res) => {
  const headers = cors(req)
  if (req.method === 'OPTIONS') {
    res.writeHead(204, headers)
    return res.end()
  }
  const url = new URL(req.url, `http://${req.headers.host}`)
  try {
    const body = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : null

    if (url.pathname.startsWith('/__test')) return await handleTest(req, res, url, body, headers)

    // Stand-in for the Federal Register documents API, used by the crons in local runs.
    if (url.pathname === '/__federal-register/api/v1/documents.json') {
      const term = url.searchParams.get('conditions[term]') || 'sample'
      const today = new Date().toISOString().slice(0, 10)
      return send(res, 200, {
        count: 1,
        results: [{
          title: `Test data: fake Federal Register notice about ${term}`,
          abstract: 'Test data: fake abstract from the local stand-in. Not a real notice.',
          html_url: `https://example.com/test-data/federal-register/${encodeURIComponent(term)}`,
          publication_date: today,
          effective_on: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
          document_number: `TEST-${encodeURIComponent(term)}`,
          agencies: [{ name: 'Test data agency' }],
        }],
      }, headers)
    }

    const apikey = req.headers.apikey
    if (apikey !== PUBLISHABLE_KEY && apikey !== SECRET_KEY) {
      return send(res, 401, { message: 'fake: missing or unknown apikey' }, headers)
    }

    if (url.pathname.startsWith('/auth/v1')) return await handleAuth(req, res, url, body, headers)

    const rest = url.pathname.match(/^\/rest\/v1\/(\w+)$/)
    if (rest) {
      // The app only reads and writes data with the secret key on the server.
      if (apikey !== SECRET_KEY) {
        return send(res, 401, { code: '42501', message: 'fake: data access needs the secret key (server only)' }, headers)
      }
      const lowered = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), String(v)]))
      const out = handleRest(store, { method: req.method, table: rest[1], searchParams: url.searchParams, headers: lowered, body })
      return send(res, out.status, out.body, { ...headers, ...(out.headers || {}) })
    }

    return send(res, 404, { message: `fake: ${url.pathname} not implemented` }, headers)
  } catch (err) {
    if (err instanceof PgError) return send(res, err.status, err.body, headers)
    console.error('[fake-supabase] error:', err)
    return send(res, 500, { message: String(err?.message || err) }, headers)
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[fake-supabase] listening on http://127.0.0.1:${PORT} (test data only)`)
})

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)))
