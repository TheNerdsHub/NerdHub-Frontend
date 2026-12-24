import { api, type PageResult } from './api.ts'

export interface Quote {
  id?: string
  quoteText: string
  quotedPersons: string[]
  submitter: string
  discordUserId?: string
  guildId?: string
  channelId?: string
  channelName?: string
  messageId?: string
  timestamp: string
  group?: { label: string; total: number }
}

export interface SpeakerList {
  revision: number
  speakers: { name: string; count: number }[]
  rules: { source: string; target: string }[]
}

export const quoteService = {
  getPage: (params: URLSearchParams, signal?: AbortSignal, archived = false) =>
    api.get<PageResult<Quote> & { groupedTotal?: number | null }>(`/api/Quotes/${archived ? 'archived/' : ''}page?${params}`, signal),

  getFilters: (archived = false) => api.get<{ persons: string[]; submitters: string[]; channels: string[] }>(
    archived ? '/api/Quotes/archived/filters' : '/api/Quotes/filters'),

  selectPerson: (person: string, archived: boolean, signal: AbortSignal) =>
    api.get<string[]>(`/api/Quotes/selection?${new URLSearchParams({ person, archived: String(archived) })}`, signal),

  selectVisible: (params: URLSearchParams, archived: boolean, signal: AbortSignal) =>
    api.get<string[]>(`/api/Quotes/selection/visible?archived=${archived}&${params}`, signal),

  setArchived: (ids: string[], archived: boolean) =>
    api.put<{ changed: number }>('/api/Quotes/archive', { ids, archived }),

  speakers: () => api.get<SpeakerList>('/api/Quotes/speakers'),

  changeSpeaker: (source: string, target: string | null, revision: number) =>
    api.put<{ revision: number }>('/api/Quotes/speakers', { source, target, revision }),

  getQuoteOfTheDay: () => api.get<Quote>('/api/Quotes/daily'),

  deleteQuote: (id: string) => api.delete(`/api/Quotes/${id}`),

}
