import { NextResponse } from 'next/server'

const loggedMissing = new Set<string>()

/** Thrown by lazy getters when a needed env var is not set. */
export class NotConfiguredError extends Error {
  readonly missing: string[]
  constructor(missing: string[]) {
    super(`not_configured: ${missing.join(', ')}`)
    this.name = 'NotConfiguredError'
    this.missing = missing
  }
}

/**
 * The one 503 shape for "this part is not set up". Names env vars in the
 * body (names only, never values) and logs them once on the server.
 */
export function notConfigured(missing: string[]): NextResponse {
  const key = missing.join(',')
  if (!loggedMissing.has(key)) {
    loggedMissing.add(key)
    console.warn(`[farmregs] Not configured: missing env ${key}`)
  }
  return NextResponse.json({ error: 'not_configured', missing }, { status: 503 })
}

/**
 * Turn an unknown error from a route into a response. NotConfiguredError
 * becomes the 503 shape; everything else is a plain 500 with no stack trace.
 */
export function errorResponse(err: unknown, label: string, message = 'Something went wrong'): NextResponse {
  if (err instanceof NotConfiguredError) return notConfigured(err.missing)
  console.error(`[farmregs] ${label}:`, err instanceof Error ? err.message : err)
  return NextResponse.json({ error: message }, { status: 500 })
}
