import { api } from './api.ts'
import type { GameDetails } from './game-service.ts'

const endpoint = '/api/Games/submissions'
export type Source = 'manual' | 'steam' | 'igdb'
export type SubmissionOptions = { igdb: boolean; owner: string | null; linked: boolean; ownerRevision: string | null }
export type Suggestion = {
  id: string
  name: string
  platform: string | null
  appId: number | null
  igdbId: number | null
  reason: string
  matchedAs: string | null
  duplicate: boolean
}
type ProviderGame = { id: number; name: string; year?: number; type?: string; platforms?: string[] }

export function suggestionQuery(source: Source, title: string, platform: string, providerId: string) {
  const params = new URLSearchParams()
  if (title.trim()) params.set('title', title.trim())
  if (source !== 'manual' && /^\d+$/.test(providerId) && Number(providerId) > 0)
    params.set(source === 'steam' ? 'appId' : 'igdbId', providerId)
  if (!params.size) return ''
  if (platform.trim()) params.set('platform', platform.trim())
  return params.toString()
}

export const submissions = {
  options: (signal: AbortSignal) => api.get<SubmissionOptions>(endpoint, signal),
  suggestions: (query: string, signal: AbortSignal) =>
    api.get<Suggestion[]>(endpoint + '/suggestions?' + query, signal),
  search: (provider: Exclude<Source, 'manual'>, title: string, signal: AbortSignal) =>
    api.get<ProviderGame[]>(endpoint + '/search?' + new URLSearchParams({ provider, title }), signal),
  create: (form: FormData) => api.post<GameDetails>(endpoint, form),
}
