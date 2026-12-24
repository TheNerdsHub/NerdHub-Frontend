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
}

export const quoteService = {
  getPage: (params: URLSearchParams, signal?: AbortSignal) =>
    api.get<PageResult<Quote>>(`/api/Quotes/page?${params}`, signal),

  getFilters: () => api.get<{ persons: string[]; submitters: string[]; channels: string[] }>('/api/Quotes/filters'),

  getQuoteOfTheDay: () => api.get<Quote>('/api/Quotes/daily'),

  deleteQuote: (id: string) => api.delete(`/api/Quotes/${id}`),

}
