import type { Quote } from '#lib/services'

export type GroupBy = 'quotedPersons' | 'submitter' | 'channel'
export type SortBy = 'timestamp' | 'submitter' | 'quotedPersons'
export type QuoteFilters = {
  sort: SortBy; descending: boolean; search: string; persons: string[]; submitters: string[];
  channels: string[]; from: string; through: string;
}

export function groupQuotes(quotes: Quote[], group: GroupBy) {
  const groups = new Map<string, Quote[]>()
  for (const quote of quotes) {
    const labels = group === 'quotedPersons'
      ? (quote.quotedPersons.length ? [...new Set(quote.quotedPersons)] : ['Unknown'])
      : [group === 'channel' ? quote.channelName || 'Unknown Channel' : quote.submitter || 'Unknown']
    for (const label of labels) {
      const entries = groups.get(label)
      if (entries) entries.push(quote)
      else groups.set(label, [quote])
    }
  }
  return [...groups]
}

export function quoteRequest(filters: QuoteFilters, page: number) {
  const params = new URLSearchParams({
    page: String(page), includeTotal: String(page === 1), search: filters.search,
    sort: filters.sort, descending: String(filters.descending),
  })
  for (const key of ['persons', 'submitters', 'channels'] as const) {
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
