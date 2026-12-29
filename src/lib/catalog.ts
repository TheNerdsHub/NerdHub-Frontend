import type { CatalogCard, GameDetails, PartyNativeMode, PartyPlay, UserMapping } from '#lib/game-service'
import { request, type PageResult } from '#lib/api'
import { nextOfferExpiry, onOfferExpiry } from '#lib/offer-expiry'
export { HttpError as ApiError } from '#lib/api'

export type { CatalogCard, GameDetails, UserMapping }
export type CatalogResult = PageResult<CatalogCard>

export type Facets = {
  genres: string[]; categories: string[]; owners?: string[]
  availableOn: string[]; availableFrom: string[]; ownedOn?: string[]
}
type OwnerIndex = { labels: ReadonlyMap<string, string>; counts: ReadonlyMap<string, number> }

const staticCache = new Map<string, { expires: number; value: Promise<unknown> }>()
let ownerIndexes = new WeakMap<readonly UserMapping[], OwnerIndex>()
const lifetime = 60_000
const totals = new Map<string, { total: number; unfilteredTotal: number; expires: number }>()
let generation = 0
let revision: string | undefined
let channel: BroadcastChannel | undefined
const changeKey = 'nerdhub-catalog-change'
let nextPriceChange = Infinity
let schedulePriceCheck: (() => void) | undefined
const subscribers = new Set<() => void>()

// Member-specific views use the same revision signal without putting their
// results in the public catalog cache.
export function observeRevision(response: Response) {
  revision ??= response.headers.get('X-Catalog-Revision') ?? undefined
}

export function onCatalogChange(update: () => void) {
  subscribers.add(update)
  return () => { subscribers.delete(update) }
}

export const emptyFacets: Facets = { genres: [], categories: [], availableOn: [], availableFrom: [] }

function hasPrices(path: string) {
  return path === '/api/catalog/featured' || path.startsWith('/api/catalog?') || path.startsWith('/api/Games/')
}

// Expiry changes the selected store and sale counts without a catalog write.
function trackOffers(path: string, data: unknown, serverTime: number) {
  if (!data || !hasPrices(path)) return
  const deadlines = path.startsWith('/api/Games/')
    ? (data as GameDetails).listings?.map(row => row.offer?.expiry)
    : (Array.isArray(data) ? data as CatalogCard[] : (data as CatalogResult).items)?.map(card => card.priceExpiry)
  const next = nextOfferExpiry(deadlines ?? [], serverTime)
  if (next < nextPriceChange) {
    nextPriceChange = next
    schedulePriceCheck?.()
  }
}

function expirePrices() {
  if (nextPriceChange > Date.now()) return false
  nextPriceChange = Infinity
  generation++
  for (const key of staticCache.keys()) if (hasPrices(key)) staticCache.delete(key)
  totals.clear()
  return true
}

export function readJson<T>(fetcher: typeof fetch, path: string, ttl = lifetime): Promise<T> {
  if (hasPrices(path)) expirePrices()
  const now = Date.now()
  const existing = staticCache.get(path)
  if (existing && existing.expires > now) return existing.value as Promise<T>

  const started = generation
  let serverTime = NaN
  const value = request<T>(path, undefined, fetcher, response => {
    if (started === generation) observeRevision(response)
    serverTime = Date.parse(response.headers.get('Date') ?? '')
  }).then(data => {
    if (started === generation && staticCache.get(path)?.value === value) trackOffers(path, data, serverTime)
    return data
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

export function clearCatalog() {
  generation++
  revision = undefined
  nextPriceChange = Infinity
  schedulePriceCheck?.()
  staticCache.clear()
  ownerIndexes = new WeakMap()
  totals.clear()
}

function changedLocally() {
  clearCatalog()
  for (const update of subscribers) update()
}

export function catalogChanged() {
  changedLocally()
  if (channel) channel.postMessage(changeKey)
  else {
    try { window.localStorage.setItem(changeKey, String(Date.now())) }
    catch { /* Focus and visible-page checks cover restricted storage. */ }
  }
}

// Cross-tab messages are hints only. Never relay a received invalidation.
export function watchCatalog(refresh: () => void, visible: () => boolean) {
  function changed() {
    changedLocally()
    refresh()
  }
  function stored(event: StorageEvent) {
    if (event.key === changeKey) changed()
  }
  try {
    channel = new BroadcastChannel(changeKey)
    channel.onmessage = changed
  } catch { window.addEventListener('storage', stored) }

  const controller = new AbortController()
  let checking = false
  async function check() {
    if (document.hidden || (!visible() && !subscribers.size)) return
    if (expirePrices()) { refresh(); return }
    if (!revision || checking) return
    const started = generation
    checking = true
    try {
      const result = await request<{ revision: string }>('/api/catalog/revision', { signal: controller.signal })
      if (!controller.signal.aborted && started === generation && result.revision !== revision) changed()
    } catch { /* Keep the last good screen offline, then retry on the next interval. */ }
    finally { checking = false }
  }
  let cancelExpiry: (() => void) | undefined
  schedulePriceCheck = () => {
    cancelExpiry?.()
    cancelExpiry = onOfferExpiry(nextPriceChange, check)
  }
  schedulePriceCheck()
  const timer = setInterval(check, lifetime)
  document.addEventListener('visibilitychange', check)
  window.addEventListener('focus', check)
  return () => {
    schedulePriceCheck = undefined
    cancelExpiry?.()
    clearInterval(timer)
    controller.abort()
    document.removeEventListener('visibilitychange', check)
    window.removeEventListener('focus', check)
    window.removeEventListener('storage', stored)
    channel?.close()
    channel = undefined
  }
}

export function gameHref(game: Pick<GameDetails, 'id' | 'appid' | 'matchedAppId'>) {
  const key = game.matchedAppId || game.appid || game.id
  return key ? `/games/${key}` : null
}

export const sortOptions = [
  ['owners', 'Owners'], ['name', 'Name'], ['price', 'Price'], ['discount', 'Discount'],
  ['playtime', 'Total Playtime'], ['lastModified', 'Last Updated'], ['appid', 'App ID'],
] as const

export const partyConnections = [
  ['online', 'Online'], ['remote', 'Remote Play'], ['local', 'Same System / Split-Screen'],
  ['lan', 'LAN'],
] as const

export function normalizePartyConnection<T extends string | null>(connection: T) {
  return connection === 'wireless' ? 'lan' : connection
}

export function partyConnectionLabel(connection: string) {
  return partyConnections.find(([value]) => value === normalizePartyConnection(connection))?.[1] ?? connection
}

export function nativePartyModes(party: PartyPlay): PartyNativeMode[] {
  const additional = party.additionalModes ?? []
  const { minPlayers, maxPlayers, connection } = party
  if (!minPlayers || !maxPlayers) return additional
  return [{ ...party, minPlayers, maxPlayers, connection: connection ?? 'online' }, ...additional]
}

export function freeVersionBadge(party?: PartyPlay | null) {
  if (!party || party.solo) return
  const native = nativePartyModes(party).find(mode => mode.freeVersions?.length)
  const mode = native ?? party.mod
  const version = mode?.freeVersions?.[0]
  if (!version) return
  const connection = partyConnectionLabel(mode?.connection ?? party.connection ?? 'online')
  return `${version.withAds ? 'Free with ads' : 'Free'} on ${version.store} · ${connection}${native ? '' : ' · Mod required'}`
}

export const partyModes = [['native', 'Native'], ['modded', 'Modded'], ['unverified', 'Unverified']] as const

export function parsePartyPlayers(value: string | null) {
  const players = Number(value)
  return Number.isInteger(players) && players >= 2 && players <= 2147483647 ? players : null
}

type CatalogUrl = { pathname: string; search: string; searchParams: Pick<URLSearchParams, 'get' | 'getAll'> }

// The API matches platform and store labels case-insensitively. Preserve the
// spelling in a shared URL so the same selection can be unchecked directly.
function availabilityValues(values: string[]) {
  const unique = new Map<string, string>()
  for (const value of values.map(item => item.trim())) {
    if (value && !unique.has(value.toLowerCase())) unique.set(value.toLowerCase(), value)
  }
  return [...unique.values()].sort()
}

export function availabilityOptions(labels: string[], selected: string[]) {
  const values = new Map(selected.map(value => [value.toLowerCase(), value]))
  return labels.map(label => ({ label, value: values.get(label.toLowerCase()) ?? label }))
}

export function catalogCriteria(url: CatalogUrl) {
  const p = url.searchParams
  const page = Number(p.get('page'))
  const partyMode = partyModes.find(([key]) => key === p.get('partyMode'))?.[0] ?? ''
  const unverified = partyMode === 'unverified'
  return {
    page: Number.isSafeInteger(page) ? Math.max(1, Math.min(page, 2147483647)) : 1,
    search: p.get('q') ?? '',
    sort: sortOptions.find(([key]) => key === p.get('sort'))?.[0] ?? 'owners',
    descending: p.get('descending') !== 'false',
    hideNoPrice: p.get('hideNoPrice') !== 'false',
    onlyOnSale: p.get('onlyOnSale') === 'true',
    multiOwner: p.get('multiOwner') === 'true',
    partyPlayers: unverified ? null : parsePartyPlayers(p.get('partyPlayers')),
    partyConnection: unverified ? '' : partyConnections.find(([key]) => key === normalizePartyConnection(p.get('partyConnection')))?.[0] ?? '',
    partyMode,
    partySingleCopy: !unverified && p.get('partySingleCopy') === 'true',
    partyCrossplay: !unverified && p.get('partyCrossplay') === 'true',
    genres: p.getAll('genres').sort(),
    categories: p.getAll('categories').sort(),
    owners: [...new Set([...p.getAll('owners'), ...p.getAll('owner')])].sort(),
    availableOn: availabilityValues(p.getAll('availableOn')),
    availableFrom: availabilityValues(p.getAll('availableFrom')),
    ownedOn: availabilityValues(p.getAll('ownedOn')),
  }
}

export function writeFacetFilters(params: URLSearchParams, criteria: ReturnType<typeof catalogCriteria>) {
  for (const key of ['genres', 'categories', 'owners', 'availableOn', 'availableFrom', 'ownedOn'] as const) {
    for (const value of [...criteria[key]].sort()) params.append(key, value)
  }
}

export function writePartyFilters(params: URLSearchParams, criteria: ReturnType<typeof catalogCriteria>) {
  if (criteria.partyPlayers !== null) params.set('partyPlayers', String(criteria.partyPlayers))
  if (criteria.partyConnection) params.set('partyConnection', criteria.partyConnection)
  if (criteria.partyMode) params.set('partyMode', criteria.partyMode)
  if (criteria.partySingleCopy) params.set('partySingleCopy', 'true')
  if (criteria.partyCrossplay) params.set('partyCrossplay', 'true')
}

export async function catalogPage(fetcher: typeof fetch, criteria: ReturnType<typeof catalogCriteria>) {
  const { page, ...filters } = criteria
  const p = new URLSearchParams({
    search: filters.search,
    sort: filters.sort, descending: String(filters.descending), hideNoPrice: String(filters.hideNoPrice),
    onlyOnSale: String(filters.onlyOnSale), multiOwner: String(filters.multiOwner),
  })
  writeFacetFilters(p, criteria)
  writePartyFilters(p, criteria)
  const key = p.toString()
  expirePrices()
  const cached = totals.get(key)
  const known = cached && cached.expires > Date.now() ? cached : undefined
  p.set('page', String(page))
  p.set('includeTotal', String(page === 1 || !known))
  const started = generation
  const result = await readJson<CatalogResult>(fetcher, `/api/catalog?${p}`)
  if (result.total !== null && started === generation) {
    totals.delete(key)
    totals.set(key, { total: result.total, unfilteredTotal: result.unfilteredTotal ?? result.total, expires: Date.now() + lifetime })
    if (totals.size > 100) {
      const oldest = totals.keys().next().value
      if (oldest) totals.delete(oldest)
    }
  }
  return {
    ...result, total: result.total ?? known?.total ?? null,
    unfilteredTotal: result.unfilteredTotal ?? result.total ?? known?.unfilteredTotal ?? null,
  }
}

export function ownerLabels(fetcher: typeof fetch) {
  return readJson<UserMapping[]>(fetcher, '/api/catalog/owners')
}

// The catalog cache shares the same array across pages until the directory changes.
export function ownerIndex(entries: readonly UserMapping[]): OwnerIndex {
  const cached = ownerIndexes.get(entries)
  if (cached) return cached
  const labels = new Map<string, string>()
  const counts = new Map<string, number>()
  for (const entry of entries) {
    const name = entry.nickname || entry.username || entry.steamId
    labels.set(entry.steamId, name)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const index = { labels, counts }
  ownerIndexes.set(entries, index)
  return index
}

export function priceText(game: CatalogCard) {
  const status = game.priceObservation?.status
  const price = game.priceOverview
  if (status === 'free' || (!status && game.isFree)) return 'Free'
  if (status === 'failed') return 'Price check failed'
  if (status === 'unavailable' || !price) return 'Unavailable'
  const amount = price.finalFormatted || `${(price.final / 100).toFixed(2)} ${price.currency}`
  if (status === 'stale') return `${amount} · Last known`
  if (!status || status === 'unverified') return `${amount} · Unverified`
  return amount
}
