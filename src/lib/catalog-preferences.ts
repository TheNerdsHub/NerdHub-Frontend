import { catalogCriteria } from '#lib/catalog'
import { getPreference, savePreference } from '#lib/preferences'

export type CatalogCriteria = ReturnType<typeof catalogCriteria>

const preferenceKey = 'nerdhub-catalog'

export function restoreCatalog(url: URL) {
  const prefs = getPreference<Omit<CatalogCriteria, 'page'>>(preferenceKey, {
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
    if (url.searchParams.has(field) || (field === 'owners' && url.searchParams.has('owner'))) continue
    if (Array.isArray(value)) {
      for (const item of value) if (typeof item === 'string') url.searchParams.append(field, item)
    } else if (['string', 'boolean'].includes(typeof value)) url.searchParams.set(field, String(value))
  }
  return catalogCriteria(url)
}

export function saveCatalog(criteria: CatalogCriteria) {
  const { page, ...settings } = criteria
  savePreference(preferenceKey, settings)
  const params = new URLSearchParams()
  if (criteria.search) params.set('q', criteria.search)
  if (criteria.sort !== 'owners') params.set('sort', criteria.sort)
  if (!criteria.descending) params.set('descending', 'false')
  if (!criteria.hideNoPrice) params.set('hideNoPrice', 'false')
  if (criteria.onlyOnSale) params.set('onlyOnSale', 'true')
  if (criteria.multiOwner) params.set('multiOwner', 'true')
  for (const key of ['genres', 'categories', 'owners'] as const) {
    for (const value of [...criteria[key]].sort()) params.append(key, value)
  }
  if (page > 1) params.set('page', String(page))
  return params.size ? `/games?${params}` : '/games'
}
