import type { Quote } from '#lib/services'

export type GroupBy = 'quotedPersons' | 'submitter' | 'channel'
export type SortBy = 'timestamp' | 'submitter' | 'quotedPersons' | 'quoteCount'
export type QuoteFilters = {
  sort: SortBy; descending: boolean; search: string; persons: string[]; speakerGroups: string[]; submitters: string[];
  channels: string[]; from: string; through: string;
}
export const quoteFacets = [['persons', 'All Quotees'], ['submitters', 'All Submitters'], ['channels', 'All Channels']] as const
const listFields = ['persons', 'speakerGroups', 'submitters', 'channels'] as const

export function groupQuotes(quotes: Quote[], group: GroupBy, permalink = false) {
  const groups = new Map<string, Quote[]>()
  for (const quote of quotes) {
    let labels: string[]
    if (quote.group) labels = [quote.group.label]
    else if (group === 'channel') labels = [quote.channelName || 'Unknown Channel']
    else if (group === 'submitter') labels = [quote.submitter || 'Unknown']
    else {
      const people = quote.quotedPersons.length ? [...new Set(quote.quotedPersons)] : ['Unknown']
      labels = permalink ? [people.join(', ')] : people
    }
    for (const label of labels) {
      const entries = groups.get(label)
      if (entries) entries.push(quote)
      else groups.set(label, [quote])
    }
  }
  return [...groups]
}

export function quoteRequest(filters: QuoteFilters, group?: GroupBy) {
  const params = new URLSearchParams({
    search: filters.search, sort: filters.sort, descending: String(filters.descending),
  })
  if (group) params.set('groupBy', group)
  for (const key of listFields) {
    for (const value of [...filters[key]].sort()) params.append(key, value)
  }
  for (const [field, value] of [['from', filters.from], ['before', filters.through]] as const) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) continue
    const date = new Date(`${value}T00:00:00`)
    if (Number.isNaN(date.valueOf())) continue
    if (field === 'before') date.setDate(date.getDate() + 1)
    params.set(field, date.toISOString())
  }
  return params.toString()
}

export function formatQuote(value: string) {
  const text = value.trim()
  return /^(?:"[\s\S]*"|“[\s\S]*”)$/u.test(text) || /^[^:\n]+:\s*["“]/u.test(text)
    ? text : `"${text}"`
}

export function readQuoteGroup(params: Pick<URLSearchParams, 'get'>): GroupBy {
  const group = params.get('groupBy')
  return group === 'channel' || group === 'submitter' ? group : 'quotedPersons'
}

export function readQuoteSort(sort: unknown): SortBy {
  return sort === 'submitter' || sort === 'quotedPersons' || sort === 'quoteCount' ? sort : 'timestamp'
}

// URL dates are local calendar days. Convert only when building the API query.
export function readQuoteFilters(params: Pick<URLSearchParams, 'size' | 'get' | 'getAll' | 'has'>, saved: QuoteFilters): QuoteFilters {
  if (!params.size || (params.size === 1 && params.has('view'))) return saved
  const list = (key: string) => [...new Set(params.getAll(key).filter(Boolean))]
  const date = (key: string) => /^\d{4}-\d\d-\d\d$/.test(params.get(key) ?? '') ? params.get(key)! : ''
  return {
    sort: readQuoteSort(params.get('sort')),
    descending: params.get('descending') !== 'false',
    search: params.get('q') ?? '', persons: list('persons'), speakerGroups: list('speakerGroups'), submitters: list('submitters'),
    channels: list('channels'), from: date('from'), through: date('through'),
  }
}

export function writeQuoteFilters(params: URLSearchParams, filters: QuoteFilters, group?: GroupBy) {
  params.delete('guildId')
  if (group) params.set('groupBy', filters.sort === 'quoteCount' ? 'quotedPersons' : group)
  for (const field of listFields) {
    params.delete(field)
    for (const value of filters[field]) params.append(field, value)
  }
  for (const [key, value] of Object.entries({ q: filters.search, from: filters.from, through: filters.through,
    sort: filters.sort === 'timestamp' ? '' : filters.sort, descending: filters.descending ? '' : 'false' })) {
    if (value) params.set(key, value)
    else params.delete(key)
  }
}

export function quoteSource(quote: Quote) {
  const ids = [quote.guildId, quote.channelId, quote.messageId]
  return ids.every(value => value && /^\d{1,20}$/.test(value)) ? 'https://discord.com/channels/' + ids.join('/') : null
}
