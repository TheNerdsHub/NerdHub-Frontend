import { getPreference, savePreference } from '#lib/preferences'
import { readQuoteSort, type QuoteFilters } from '#lib/quotes'

const filtersKey = 'nerdhub-quotes'
const sortKey = 'nerdhub-quote-sort'
const legacyKeys = {
  search: 'quotesPage_search', persons: 'quotesPage_selectedPersons', submitters: 'quotesPage_selectedSubmitters',
  channels: 'quotesPage_selectedChannels', from: 'quotesPage_dateFrom', through: 'quotesPage_dateTo',
}
type Display = Pick<QuoteFilters, 'sort' | 'descending'>
type PrivateFilters = Omit<QuoteFilters, keyof Display>
type TabSettings = { scope: string; historyKey: string; filters?: PrivateFilters }

function privateFilters(saved?: Partial<PrivateFilters>): PrivateFilters {
  const names = (items?: string[]) => Array.isArray(items) ? items.filter(item => typeof item === 'string') : []
  return {
    search: typeof saved?.search === 'string' ? saved.search : '',
    persons: names(saved?.persons), speakerGroups: names(saved?.speakerGroups),
    submitters: names(saved?.submitters), channels: names(saved?.channels),
    from: typeof saved?.from === 'string' ? saved.from : '',
    through: typeof saved?.through === 'string' ? saved.through : '',
  }
}

function clearLegacy() {
  try {
    window.localStorage.removeItem(filtersKey)
    for (const key of Object.values(legacyKeys)) window.localStorage.removeItem(key)
  } catch { /* Storage is optional. */ }
}

export class QuotePreferences {
  private tab?: TabSettings

  // Mark app-generated searches so a reload or Back after an account change
  // can distinguish them from a newly opened shared link. Keep the actual
  // session ID out of browser history.
  get historyState() { return this.tab ? { quoteSearch: this.tab.historyKey } : {} }
  staleSearch(state: object) {
    return 'quoteSearch' in state && state.quoteSearch !== this.tab?.historyKey
  }

  start(session: { loginEnabled: boolean; user: unknown; sessionId?: string }) {
    const scope = session.loginEnabled === false ? 'open' : session.user ? session.sessionId : undefined
    const combined = getPreference<QuoteFilters | null>(filtersKey, null)
    if (combined) savePreference(sortKey, { sort: combined.sort, descending: combined.descending })
    if (!scope) return this.clear()

    const saved = getPreference<TabSettings | null>(filtersKey, null, 'sessionStorage')
    const same = saved?.scope === scope && !!saved.historyKey
    this.tab = same ? saved : { scope, historyKey: crypto.getRandomValues(new Uint32Array(4)).join('-') }
    // Older keys have no owner. Import private fields only in an established
    // session or on an installation that does not use sign-in.
    if (same || (!session.loginEnabled && !saved)) {
      const legacy = combined ?? Object.fromEntries(
        Object.entries(legacyKeys).map(([field, key]) => [field, getPreference(key, null)]))
      if (Object.values(legacy).some(value => value != null)) this.tab.filters = privateFilters(legacy)
    }
    savePreference(filtersKey, this.tab, 'sessionStorage')
    clearLegacy()
  }

  clear() {
    this.tab = undefined
    try { window.sessionStorage.removeItem(filtersKey) } catch { /* Storage is optional. */ }
    clearLegacy()
  }

  restore(): QuoteFilters {
    const display = getPreference<Display | null>(sortKey, null)
    const sort = display?.sort ?? getPreference('quotesPage_sortBy', 'timestamp')
    const descending = display?.descending ?? (getPreference('quotesPage_sortDirection', 'desc') === 'desc')
    return {
      sort: readQuoteSort(sort),
      descending: descending !== false,
      ...privateFilters(this.tab?.filters),
    }
  }

  save({ sort, descending, ...filters }: QuoteFilters) {
    savePreference(sortKey, { sort, descending })
    if (!this.tab) return
    this.tab.filters = privateFilters(filters)
    savePreference(filtersKey, this.tab, 'sessionStorage')
  }
}

// A stale tab must not automatically replay the old member's search after
// reloading. Freshly opened links still use their explicit URL filters.
export function expiredQuoteHref(url: Pick<URL, 'href' | 'pathname'>) {
  if (url.pathname !== '/quotes' && url.pathname !== '/quotes/') return
  const safe = new URL(url.href)
  for (const field of ['q', 'persons', 'speakerGroups', 'submitters', 'channels', 'from', 'through', 'guildId', 'quote']) {
    if (safe.searchParams.has(field)) safe.searchParams.delete(field)
  }
  if (safe.href !== url.href) return safe.pathname + safe.search + safe.hash
}
