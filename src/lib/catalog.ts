import { getApiRoot, type GameDetails, type UserMapping } from '#lib/services'

export type { GameDetails, UserMapping }

export type CatalogResult = {
  items: GameDetails[]
  total: number | null
  hasMore: boolean
}

export type Facets = { genres: string[]; categories: string[]; owners: string[] }

const staticCache = new Map<string, { expires: number; value: Promise<unknown> }>()
const totals = new Map<string, number>()
let catalogLocation = '/games'

export const emptyFacets: Facets = { genres: [], categories: [], owners: [] }

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`NerdHub request returned ${status}`)
  }
}

export function readJson<T>(fetcher: typeof fetch, path: string, ttl = 60_000): Promise<T> {
  const now = Date.now()
  const existing = staticCache.get(path)
  if (existing && existing.expires > now) return existing.value as Promise<T>

  const value = fetcher(`${getApiRoot()}${path}`).then(async response => {
    if (!response.ok) throw new ApiError(response.status)
    return await response.json() as T
  }).catch(error => {
    if (staticCache.get(path)?.value === value) staticCache.delete(path)
    throw error
  })
  staticCache.delete(path)
  staticCache.set(path, { expires: now + ttl, value })
  if (staticCache.size > 100) {
    const oldest = staticCache.keys().next().value
    if (oldest) staticCache.delete(oldest)
  }
  return value
}

export function invalidateReads(...prefixes: string[]) {
  for (const key of staticCache.keys()) {
    if (prefixes.some(prefix => key.startsWith(prefix))) staticCache.delete(key)
  }
  if (prefixes.includes('/api/catalog?')) totals.clear()
}

export const sortOptions = [
  ['owners', 'Owners'], ['name', 'Name'], ['price', 'Price'], ['discount', 'Discount'],
  ['lastModified', 'Last updated'], ['appid', 'App ID'],
] as const

type CatalogUrl = { pathname: string; search: string; searchParams: Pick<URLSearchParams, 'get' | 'getAll'> }

export function catalogCriteria(url: CatalogUrl) {
  const p = url.searchParams
  const page = Number(p.get('page'))
  return {
    page: Number.isSafeInteger(page) ? Math.max(1, Math.min(page, 2147483647)) : 1,
    search: p.get('q') ?? '',
    sort: sortOptions.find(([key]) => key === p.get('sort'))?.[0] ?? 'owners',
    descending: p.get('descending') !== 'false',
    hideNoPrice: p.get('hideNoPrice') !== 'false',
    onlyOnSale: p.get('onlyOnSale') === 'true',
    multiOwner: p.get('multiOwner') === 'true',
    genres: p.getAll('genres').sort(),
    categories: p.getAll('categories').sort(),
    owners: [...new Set([...p.getAll('owners'), ...p.getAll('owner')])].sort(),
  }
}

export async function catalogPage(fetcher: typeof fetch, criteria: ReturnType<typeof catalogCriteria>) {
  const { page, genres, categories, owners, ...filters } = criteria
  const p = new URLSearchParams({
    page: String(page), includeTotal: String(page === 1), search: filters.search,
    sort: filters.sort, descending: String(filters.descending), hideNoPrice: String(filters.hideNoPrice),
    onlyOnSale: String(filters.onlyOnSale), multiOwner: String(filters.multiOwner),
  })
  for (const [key, values] of [['genres', genres], ['categories', categories], ['owners', owners]] as const) {
    for (const value of values) p.append(key, value)
  }
  const result = await readJson<CatalogResult>(fetcher, `/api/catalog?${p}`)
  p.set('page', '1')
  p.set('includeTotal', 'true')
  const key = p.toString()
  if (result.total !== null) {
    totals.delete(key)
    totals.set(key, result.total)
    if (totals.size > 100) {
      const oldest = totals.keys().next().value
      if (oldest) totals.delete(oldest)
    }
  }
  return { ...result, total: result.total ?? totals.get(key) ?? null }
}

export function ownerLabels(fetcher: typeof fetch) {
  return readJson<UserMapping[]>(fetcher, '/api/catalog/owners', 300_000)
}

export function setCatalogLocation(url: CatalogUrl) {
  catalogLocation = url.pathname + url.search
}

export function getCatalogLocation() {
  return catalogLocation
}

export function priceText(game: GameDetails) {
  const status = game.priceObservation?.status
  const price = game.priceOverview
  if (status === 'free' || (!status && game.isFree)) return 'Free'
  if (status === 'unavailable' || status === 'failed' || !price) return 'Unavailable'
  const amount = price.finalFormatted || `${(price.final / 100).toFixed(2)} ${price.currency}`
  if (status === 'stale') return `${amount} · Last known`
  if (!status) return `${amount} · Unverified`
  return amount
}

export function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return hours ? `${hours}h${remainder ? ` ${remainder}m` : ''}` : `${remainder}m`
}
