import { catalogCriteria, writePartyFilters } from '#lib/catalog'
import { getPreference, savePreference } from '#lib/preferences'

export type CatalogCriteria = ReturnType<typeof catalogCriteria>

const preferenceKey = 'nerdhub-catalog'

// A guest's address bar, Back target and sign-in destination must not retain a member identifier.
// Keep public criteria (including sort=owners and multiOwner), page and fragment intact.
export function guestCatalogHref(url: Pick<URL, 'href' | 'pathname'>) {
  if (url.pathname !== '/games' && url.pathname !== '/games/') return
  const safe = new URL(url.href)
  const keys = [...safe.searchParams.keys()].filter(key => /^owners?(?:\[\d*\])?$/i.test(key))
  if (!keys.length) return
  for (const key of keys) safe.searchParams.delete(key)
  return safe.pathname + safe.search + safe.hash
}

export function forgetOwners() {
  const saved = getPreference<Partial<CatalogCriteria> & { owner?: string }>(preferenceKey, {})
  if (saved?.owners || saved?.owner) {
    delete saved.owners
    delete saved.owner
    savePreference(preferenceKey, saved)
  }
  try {
    localStorage.removeItem('gamesPage_owner')
    localStorage.removeItem('gamesPage_owners')
  } catch { /* Storage is optional. */ }
}

export function restoreCatalog(url: URL) {
  if (url.search) return catalogCriteria(url)

  const prefs = getPreference<Partial<Omit<CatalogCriteria, 'page'>>>(preferenceKey, {
    search: getPreference('gamesPage_q', ''),
    sort: getPreference('gamesPage_sortBy', 'owners'),
    descending: getPreference('gamesPage_sortDesc', true),
    hideNoPrice: getPreference('gamesPage_hideNoPrice', true),
    onlyOnSale: getPreference('gamesPage_onlyOnSale', false),
    multiOwner: getPreference('gamesPage_multiOwner', false),
    genres: getPreference('gamesPage_tags', []),
    categories: getPreference('gamesPage_cats', []),
    owners: getPreference('gamesPage_owners', []),
  })

  for (const [key, value] of Object.entries(prefs ?? {})) {
    const field = key === 'search' ? 'q' : key
    if (Array.isArray(value)) {
      for (const item of value) if (typeof item === 'string') url.searchParams.append(field, item)
    } else if (['string', 'boolean', 'number'].includes(typeof value)) url.searchParams.set(field, String(value))
  }
  return catalogCriteria(url)
}

export function saveCatalog(criteria: CatalogCriteria) {
  const { page: _page, ...settings } = criteria
  savePreference(preferenceKey, settings)
  return catalogHref(criteria)
}

export function catalogHref(criteria: CatalogCriteria) {
  const params = new URLSearchParams()
  if (criteria.search) params.set('q', criteria.search)
  if (criteria.sort !== 'owners') params.set('sort', criteria.sort)
  if (!criteria.descending) params.set('descending', 'false')
  if (!criteria.hideNoPrice) params.set('hideNoPrice', 'false')
  if (criteria.onlyOnSale) params.set('onlyOnSale', 'true')
  if (criteria.multiOwner) params.set('multiOwner', 'true')
  writePartyFilters(params, criteria)
  for (const key of ['genres', 'categories', 'owners'] as const) {
    for (const value of [...criteria[key]].sort()) params.append(key, value)
  }
  if (criteria.page > 1 || !params.size) params.set('page', String(criteria.page))
  return `/games?${params}`
}
