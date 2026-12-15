import OpenAI from 'openai'
import { getOpenAIConfig } from './env'
import { NotConfiguredError } from './http'

let cached: { key: string; baseURL?: string; client: OpenAI } | null = null

/**
 * OpenAI client built on first use. OPENAI_BASE_URL lets local tests point it
 * at the fake server in scripts/fake-openai. Throws NotConfiguredError when
 * OPENAI_API_KEY is missing.
 */
export function getOpenAI(): OpenAI {
  const cfg = getOpenAIConfig()
  if (!cfg.ok) throw new NotConfiguredError(cfg.missing)
  const { apiKey, baseURL } = cfg.value
  if (cached && cached.key === apiKey && cached.baseURL === baseURL) return cached.client
  const client = new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) })
  cached = { key: apiKey, baseURL, client }
  return client
}

export const FAIRCHILD_MODEL = 'gpt-4o-mini'
