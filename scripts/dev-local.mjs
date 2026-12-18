#!/usr/bin/env node
// npm run dev:local
// Starts the local fakes (Supabase on 54417, OpenAI on 54418, Stripe on 54419)
// and the Next.js app on 3417 with env pointing at them. No live service is used.
//
// Flags:
//   --start       run `next start` (needs a build made with `npm run build:local`)
//   --build       run `next build` with the local env, then exit
//   --no-openai   leave OPENAI_API_KEY unset (to see the "Fairchild is not available" state)
//   --no-stripe   leave the Stripe env unset (to see "Billing is not switched on yet")

import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { localEnv, assertNoRealEnvFiles, APP_PORT, FAKE_SUPABASE_PORT, FAKE_OPENAI_PORT } from './local-env.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const mode = args.has('--build') ? 'build' : args.has('--start') ? 'start' : 'dev'

assertNoRealEnvFiles(root)

const env = { ...process.env, ...localEnv({ openai: !args.has('--no-openai'), stripe: !args.has('--no-stripe') }) }
const children = []

function run(cmd, cmdArgs, name, extraEnv = {}) {
  const child = spawn(cmd, cmdArgs, { cwd: root, env: { ...env, ...extraEnv }, stdio: ['ignore', 'inherit', 'inherit'] })
  child.on('exit', code => {
    if (!shuttingDown) {
      console.log(`[dev:local] ${name} exited with code ${code}; stopping everything.`)
      shutdown(code ?? 1)
    }
  })
  children.push(child)
  return child
}

let shuttingDown = false
function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  for (const c of children) if (c.exitCode === null) c.kill('SIGTERM')
  setTimeout(() => process.exit(code), 1500).unref()
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

async function waitFor(url, label, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1000) })
      if (r.ok) return
    } catch {
      // not up yet
    }
    await new Promise(r => setTimeout(r, 250))
  }
  console.error(`[dev:local] ${label} did not start within ${timeoutMs / 1000}s`)
  shutdown(1)
}

if (mode === 'build') {
  const b = spawn('npx', ['next', 'build'], { cwd: root, env, stdio: 'inherit' })
  b.on('exit', code => process.exit(code ?? 1))
} else {
  run(process.execPath, ['scripts/fake-supabase/server.mjs'], 'fake-supabase')
  run(process.execPath, ['scripts/fake-openai/server.mjs'], 'fake-openai')
  run(process.execPath, ['scripts/fake-stripe/server.mjs'], 'fake-stripe')
  await waitFor(`http://127.0.0.1:${FAKE_SUPABASE_PORT}/__test/health`, 'fake-supabase')
  await waitFor(`http://127.0.0.1:${FAKE_OPENAI_PORT}/health`, 'fake-openai')
  await waitFor(`http://127.0.0.1:54419/health`, 'fake-stripe')
  console.log(`[dev:local] fakes are up. Starting Next.js (${mode}) on http://127.0.0.1:${APP_PORT}`)
  run('npx', ['next', mode, '-p', String(APP_PORT), '-H', '127.0.0.1'], `next ${mode}`)
}
