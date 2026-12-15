/**
 * Only allow same-site paths such as "/dashboard".
 * Blocks "//evil.example", "/\evil.example" and absolute URLs.
 */
export function safeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next) return fallback
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback
  return next
}
