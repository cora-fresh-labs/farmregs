#!/usr/bin/env node
// Local fake OpenAI Chat Completions endpoint for FarmRegs tests.
// Every reply starts with "Test data:". Listens on 127.0.0.1 only.

import http from 'node:http'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.FAKE_OPENAI_PORT || 54418)

function reply(messages) {
  const system = messages.find(m => m.role === 'system')?.content || ''
  const last = [...messages].reverse().find(m => m.role === 'user')?.content || ''

  // Cron change summaries ask for JSON.
  if (system.includes('You analyze agricultural regulation changes')) {
    return JSON.stringify({
      summary: 'Test data: canned summary from the local fake OpenAI server.',
      severity: 'info',
      change_type: 'guidance',
    })
  }

  const lines = [
    'Test data: this is a canned reply from the local fake OpenAI server.',
    `You asked: ${String(last).slice(0, 200)}`,
    'It is not compliance advice.',
  ]
  if (/\b(draft|write|generate|pre-?fill)\b/i.test(last)) {
    lines.push('Test data: line 4 of a drafted answer.', 'Test data: line 5 of a drafted answer.', 'Test data: line 6, the end of the draft.')
  }
  return lines.join('\n')
}

const server = http.createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  let body = {}
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  } catch {
    body = {}
  }

  if (req.method === 'POST' && req.url.replace(/\/+$/, '').endsWith('/chat/completions')) {
    if (!String(req.headers.authorization || '').startsWith('Bearer ')) {
      res.writeHead(401, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ error: { message: 'fake: missing key' } }))
    }
    const content = reply(Array.isArray(body.messages) ? body.messages : [])
    const out = {
      id: `chatcmpl-test-${randomUUID()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: body.model || 'fake-model',
      choices: [{ index: 0, message: { role: 'assistant', content, refusal: null }, logprobs: null, finish_reason: 'stop' }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify(out))
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end('{"ok":true}')
  }

  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ error: { message: `fake: ${req.method} ${req.url} not implemented` } }))
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[fake-openai] listening on http://127.0.0.1:${PORT}/v1 (test data only)`)
})

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)))
