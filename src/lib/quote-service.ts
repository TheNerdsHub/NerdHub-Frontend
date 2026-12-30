import { api, request, type PageResult } from './api.ts'

export interface Quote {
  id?: string
  quoteText: string
  quotedPersons: string[]
  submitter: string
  discordUserId?: string
  guildId?: string | null
  channelId?: string
  channelName?: string
  messageId?: string
  timestamp: string
  group?: { label: string; total: number; speakerGroupId?: string }
}

export interface QuoteLibrary {
  items: Quote[]
  groups: { label: string; indexes: number[]; speakerGroupId?: string }[]
  unfilteredTotal: number
}

// Retain one response in this browser session only. Even a matching URL must
// pass the current access and freshness checks before a cached body is used.
export class QuoteLibraryCache {
  private saved?: { endpoint: string; tag: string; data: QuoteLibrary }
  private version = 0

  clear() {
    this.version++
    this.saved = undefined
  }

  async load(params: URLSearchParams, signal: AbortSignal, archived: boolean) {
    const endpoint = `/api/Quotes/${archived ? 'archived/' : ''}library?${params}`
    const previous = this.saved?.endpoint === endpoint ? this.saved : undefined
    const version = ++this.version
    const { data, tag } = await api.conditional<QuoteLibrary>(endpoint, previous?.tag, signal)
    signal.throwIfAborted()
    if (version !== this.version) throw new DOMException('Superseded quote request', 'AbortError')
    if (data === null && previous) return previous.data
    if (!data) throw new Error('Missing quote library')
    this.saved = tag ? { endpoint, data, tag } : undefined
    return data
  }
}

export interface SpeakerGroup {
  id: string
  name: string
  members: string[]
  count: number
}

export interface SpeakerList {
  revision: number
  speakers: { name: string; count: number }[]
  rules: { source: string; target: string }[]
  groups: SpeakerGroup[]
}

export interface SpeakerSource {
  revision: number
  aliasRevision: number
  archived: boolean
  quoteText: string
  quotedPersons: string[]
  resolvedPersons: string[]
}

export interface SpeakerAssignment {
  sourceIndex: number | null
  name: string
}

export interface ReassignmentPreview {
  token: string
  after: Pick<SpeakerSource, 'quotedPersons' | 'resolvedPersons' | 'quoteText'> & {
    changedLines: number[]
    reviewLines: number[]
  }
}

export interface SelectedSpeakers {
  selection: string
  selected: number
  speakers: { name: string; shownAs: string; count: number }[]
}

export interface BulkSpeakerPreview {
  token: string
  selected: number
  changed: number
  combined: number
  changedLines: number
  reviewLines: number
  page: number
  pages: number
  items: {
    id: string
    before: Pick<SpeakerSource, 'quotedPersons' | 'resolvedPersons' | 'quoteText'>
    after: ReassignmentPreview['after']
  }[]
}

const selectedSpeakers = '/api/Quotes/selection/speakers'

export const quoteService = {
  getPage: (params: URLSearchParams, signal?: AbortSignal, archived = false) =>
    api.get<PageResult<Quote> & { groupedTotal?: number | null }>(`/api/Quotes/${archived ? 'archived/' : ''}page?${params}`, signal),

  getFilters: (archived = false) => api.get<{
    persons: string[]; submitters: string[]; channels: string[]; speakerGroups?: Pick<SpeakerGroup, 'id' | 'name'>[]
  }>(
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

  saveGroup: (id: string | undefined, name: string, members: string[], revision: number) =>
    api.put<{ revision: number; id: string }>('/api/Quotes/speakers/groups', { id, name, members, revision }),

  deleteGroup: (id: string, revision: number) =>
    api.delete(`/api/Quotes/speakers/groups/${encodeURIComponent(id)}?revision=${revision}`),

  speakerSource: (id: string) => api.get<SpeakerSource>(`/api/Quotes/${id}/speakers`),

  previewReassignment: (id: string, source: SpeakerSource, speakers: SpeakerAssignment[], updateDialogue: boolean) =>
    api.post<ReassignmentPreview>(`/api/Quotes/${id}/speakers/preview`, {
      revision: source.revision, aliasRevision: source.aliasRevision, speakers, updateDialogue,
    }),

  reassignSpeakers: (id: string, revision: number, token: string) =>
    api.patch<{ revision: number }>(`/api/Quotes/${id}/speakers`, { revision, token }),

  selectedSpeakers: (ids: string[], archived: boolean) =>
    api.post<SelectedSpeakers>(selectedSpeakers, { ids, archived }),

  previewReplacement: (selection: string, source: string, target: string, updateDialogue: boolean) =>
    api.post<BulkSpeakerPreview>(`${selectedSpeakers}/preview`, { selection, source, target, updateDialogue }),

  replacementPage: (token: string, page: number) =>
    api.post<BulkSpeakerPreview>(`${selectedSpeakers}/page`, { token, page }),

  replaceSelectedSpeaker: (token: string) =>
    api.patch<{ changed: number; conflicts: number }>(selectedSpeakers, { token }),

  getQuoteOfTheDay: (signal?: AbortSignal, received?: (serverTime: number) => void) =>
    request<Quote>('/api/Quotes/daily', { signal }, fetch, response => {
      received?.(Date.parse(response.headers.get('Date') ?? ''))
    }),

  deleteQuote: (id: string) => api.delete(`/api/Quotes/${id}`),

}
