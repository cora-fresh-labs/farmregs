/**
 * Only allow same-site paths such as "/dashboard".
 * Blocks "//evil.example", "/\evil.example" and absolute URLs.
 */
export function safeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next) return fallback
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback
  return next
}

/**
 * The origin the browser actually used (from the Host header), so redirects
 * stay on the same host as the session cookie. Falls back to the request URL.
 */
export function requestOrigin(req: Request): string {
  const fallback = new URL(req.url)
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host')
  if (!host || !/^[a-z0-9.\-]+(:\d+)?$/i.test(host)) return fallback.origin
  const proto = (req.headers.get('x-forwarded-proto') || fallback.protocol.replace(':', '')).split(',')[0].trim()
  return `${proto === 'https' ? 'https' : 'http'}://${host}`
}
