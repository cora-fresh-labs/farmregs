/**
 * Fairchild chat helpers shared by the route and tests.
 */

export type ChatMessage = { role: 'user' | 'assistant'; content: string }

// Requests that ask Fairchild to write something for the farmer. These are the
// Pro feature: free users get a short preview only.
const GENERATION_TRIGGERS = [
  /\bdraft\s+(my|a|the)\b/i,
  /\bgenerate\s+(my|a|the)\b/i,
  /\bpre-?fill\b/i,
  /\bcreate\s+a\s+checklist\s+for\b/i,
  /\bwrite\s+(my|a|the)\b/i,
]

export function isGenerationRequest(message: string): boolean {
  return GENERATION_TRIGGERS.some(pattern => pattern.test(message))
}

export const GATED_PREVIEW_LINES = 3

/** The first few lines of a drafted answer. The rest never leaves the server for free users. */
export function gatedPreview(content: string): string {
  return content.split('\n').slice(0, GATED_PREVIEW_LINES).join('\n')
}

const MAX_MESSAGES = 20
const MAX_CHARS = 4000

/**
 * Keep only user and assistant turns with string content, capped in count and
 * length. A browser cannot inject a system prompt.
 */
export function sanitizeChatMessages(input: unknown): ChatMessage[] {
  if (!Array.isArray(input)) return []
  const out: ChatMessage[] = []
  for (const m of input.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== 'object') continue
    const { role, content } = m as { role?: unknown; content?: unknown }
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue
    const trimmed = content.slice(0, MAX_CHARS)
    if (!trimmed.trim()) continue
    out.push({ role, content: trimmed })
  }
  return out
}
