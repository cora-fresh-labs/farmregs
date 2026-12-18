#!/usr/bin/env node
// Local fake of the few Stripe API calls FarmRegs makes (Checkout Session,
// Billing Portal Session). TEST DATA ONLY. Listens on 127.0.0.1 only.
// The app talks to it only when STRIPE_API_BASE points here and the key is a
// test-mode key (see lib/stripe.ts).

import http from 'node:http'
import { randomBytes } from 'node:crypto'

const PORT = Number(process.env.FAKE_STRIPE_PORT || 54419)
const sessions = []

function id(prefix) {
  return `${prefix}_test_${randomBytes(8).toString('hex')}`
}

function parseForm(raw) {
  // Stripe sends application/x-www-form-urlencoded with bracket keys.
  const out = {}
  for (const [k, v] of new URLSearchParams(raw)) out[k] = v
  return out
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

const server = http.createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks).toString('utf8')
  const url = new URL(req.url, `http://${req.headers.host}`)

  if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true })

  if (req.method === 'GET' && url.pathname === '/__test/sessions') return json(res, 200, sessions)

  if (req.method === 'GET' && url.pathname.startsWith('/mock-checkout/')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    return res.end('<!doctype html><title>Test data: mock checkout</title><h1>Test data: mock Stripe checkout page</h1><p>No payment is taken. This page exists only for local tests.</p>')
  }
  if (req.method === 'GET' && url.pathname.startsWith('/mock-portal/')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    return res.end('<!doctype html><title>Test data: mock portal</title><h1>Test data: mock Stripe billing portal</h1>')
  }

  const auth = String(req.headers.authorization || '')
  if (!auth.startsWith('Bearer sk_test_')) {
    return json(res, 401, { error: { type: 'invalid_request_error', message: 'fake: test-mode key required' } })
  }

  if (req.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
    const form = parseForm(raw)
    const sid = id('cs')
    const session = {
      id: sid,
      object: 'checkout.session',
      mode: form.mode,
      client_reference_id: form.client_reference_id || null,
      customer_email: form.customer_email || null,
      customer: form.customer || null,
      success_url: form.success_url,
      cancel_url: form.cancel_url,
      metadata: Object.fromEntries(Object.entries(form).filter(([k]) => k.startsWith('metadata[')).map(([k, v]) => [k.slice(9, -1), v])),
      line_items_price: form['line_items[0][price]'],
      url: `http://127.0.0.1:${PORT}/mock-checkout/${sid}`,
      livemode: false,
    }
    sessions.push(session)
    return json(res, 200, session)
  }

  if (req.method === 'POST' && url.pathname === '/v1/billing_portal/sessions') {
    const form = parseForm(raw)
    const pid = id('bps')
    return json(res, 200, { id: pid, object: 'billing_portal.session', customer: form.customer, return_url: form.return_url, url: `http://127.0.0.1:${PORT}/mock-portal/${pid}`, livemode: false })
  }

  return json(res, 404, { error: { type: 'invalid_request_error', message: `fake: ${req.method} ${url.pathname} not implemented` } })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[fake-stripe] listening on http://127.0.0.1:${PORT} (test data only)`)
})

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)))
