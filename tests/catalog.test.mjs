import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ApiError, availabilityOptions, catalogChanged, catalogCriteria, catalogPage, clearCatalog, freeVersionBadge, gameHref,
  nativePartyModes, ownerIndex, ownerLabels, readJson,
} from '../src/lib/catalog.ts'
import { catalogHref, forgetOwners, guestCatalogHref, restoreCatalog, saveCatalog } from '../src/lib/catalog-preferences.ts'
import { formatPlaytime } from '../src/lib/game-utils.ts'
import { titleLabel } from '../src/lib/labels.ts'

const criteria = page => catalogCriteria(new URL('https://test.invalid/games?page=' + page))
const response = total => Response.json({ items: [], hasMore: true, total })

test('guest URLs discard every private owner key without mutating filters, position or other pages', () => {
  const input = new URL('https://test.invalid/games?owner=1&owners=2&owners=3&OWNERS=4&owners%5B0%5D=5' +
    '&sort=owners&multiOwner=true&genres=Art&genres=Space+Sim&page=2#game-20')
  const safe = guestCatalogHref(input)
  assert.equal(safe, '/games?sort=owners&multiOwner=true&genres=Art&genres=Space+Sim&page=2#game-20')
  assert.deepEqual(catalogCriteria(input).owners, ['1', '2', '3'])
  assert.equal(guestCatalogHref(new URL(safe, input)), undefined)
  assert.equal(guestCatalogHref(new URL('/games?owner=1', input)), '/games')
  assert.equal(guestCatalogHref(new URL('/brackets?owner=1', input)), undefined)
})

test('library defaults to owners descending with unpriced Steam games hidden and honors explicit choices', () => {
  const defaults = restoreCatalog(new URL('https://test.invalid/games'))
  assert.equal(defaults.sort, 'owners')
  assert.equal(defaults.descending, true)
  assert.equal(defaults.hideNoPrice, true)
  assert.equal(criteria(2).hideNoPrice, true)
  const all = { ...defaults, hideNoPrice: false, sort: 'price', descending: false }
  assert.equal(catalogHref(all), '/games?sort=price&descending=false&hideNoPrice=false')
  assert.deepEqual(restoreCatalog(new URL(catalogHref(all), 'https://test.invalid')), all)
})

test('platform, store and copy filters round-trip independently and sign-out preserves only the public filters', t => {
  const previous = globalThis.window
  t.after(() => { globalThis.window = previous })
  const saved = new Map()
  globalThis.window = { localStorage: {
    getItem: key => saved.get(key) ?? null, setItem: (key, val) => saved.set(key, val), removeItem: key => saved.delete(key),
  } }

  const base = 'https://test.invalid/games'
  const url = new URL('?availableOn=pc&availableOn=PC&availableOn=Linux&availableOn=&availableFrom=GOG&availableFrom=ABC+%26+Co&ownedOn=PlayStation&page=3', base)
  const filters = restoreCatalog(url)
  assert.deepEqual(filters.availableOn, ['Linux', 'pc'])
  assert.deepEqual(availabilityOptions(['PC', 'Mac', 'Linux'], filters.availableOn), [
    { label: 'PC', value: 'pc' }, { label: 'Mac', value: 'Mac' }, { label: 'Linux', value: 'Linux' },
  ])
  assert.deepEqual(filters.availableFrom, ['ABC & Co', 'GOG'])
  assert.deepEqual(filters.ownedOn, ['PlayStation'])

  const href = saveCatalog(filters)
  assert.deepEqual(restoreCatalog(new URL(href, base)), filters)
  assert.deepEqual(restoreCatalog(new URL(base)), { ...filters, page: 1 })
  assert.deepEqual(restoreCatalog(new URL('?page=2', base)), criteria(2))
  forgetOwners()
  assert.deepEqual(restoreCatalog(new URL(base)), { ...filters, ownedOn: [], page: 1 })
  const safe = guestCatalogHref(new URL(href + '&OwnedOn%5B0%5D=Xbox#game', base))
  assert.equal(safe, '/games?availableOn=Linux&availableOn=pc&availableFrom=ABC+%26+Co&availableFrom=GOG&page=3#game')
})

test('availability filters reach the API as repeated parameters, with separate totals per combination', async () => {
  clearCatalog()
  const calls = []
  const request = async path => {
    const p = new URL(path, 'https://test.invalid').searchParams
    calls.push([p.getAll('availableOn'), p.getAll('availableFrom'), p.getAll('ownedOn'), p.get('includeTotal')])
    return response(p.get('includeTotal') === 'true' ? 85 : null)
  }
  const filters = { ...criteria(1), availableOn: ['PC', 'Linux'], availableFrom: ['Steam', 'GOG'], ownedOn: ['PC'] }
  await catalogPage(request, filters)
  await catalogPage(request, { ...filters, page: 2, availableOn: ['Linux', 'PC'] })
  await catalogPage(request, { ...filters, page: 2, ownedOn: [] })
  assert.deepEqual(calls, [
    [['Linux', 'PC'], ['GOG', 'Steam'], ['PC'], 'true'],
    [['Linux', 'PC'], ['GOG', 'Steam'], ['PC'], 'false'],
    [['Linux', 'PC'], ['GOG', 'Steam'], [], 'true'],
  ])
})

test('a deep link counts matches and all games once, then reuses both totals until invalidation', async () => {
  catalogChanged()
  const calls = []
  const request = async path => {
    const p = new URL(path, 'https://test.invalid').searchParams
    const count = p.get('includeTotal') === 'true'
    calls.push(count)
    return Response.json({ items: [], hasMore: true, total: count ? 120 : null, unfilteredTotal: count ? 170 : null })
  }
  for (const page of [2, 3]) {
    const result = await catalogPage(request, criteria(page))
    assert.equal(result.total, 120)
    assert.equal(result.unfilteredTotal, 170)
  }
  catalogChanged()
  await catalogPage(request, criteria(3))
  assert.deepEqual(calls, [true, false, true])
})

test('descriptive labels keep acronyms, small words and mixed-case platform names', () => {
  assert.equal(titleLabel('Browse the library'), 'Browse the Library')
  assert.equal(titleLabel('multi-player with PvP and VR'), 'Multi-Player with PvP and VR')
  assert.equal(titleLabel('Remote play on iOS'), 'Remote Play on iOS')
  assert.equal(titleLabel('Sort by'), 'Sort By')
})

test('card links preserve the chosen edition while sharing canonical and manual fallbacks', () => {
  assert.equal(gameHref({ id: 'a', appid: 30, matchedAppId: 40 }), '/games/40')
  assert.equal(gameHref({ id: 'a', appid: 30 }), '/games/30')
  assert.equal(gameHref({ id: 'a', appid: null }), '/games/a')
  assert.equal(gameHref({ appid: null }), null)
})

test('cards consider every native mode before showing a mod requirement', () => {
  const primary = { minPlayers: 2, maxPlayers: 4, singleCopy: false }
  const local = { ...primary, connection: 'local', singleCopy: true, freeVersions: [] }
  const lan = { ...primary, connection: 'wireless', freeVersions: [{ store: 'GOG', withAds: false }] }
  const mod = { maxPlayers: 8, allPlayers: true, freeVersions: lan.freeVersions }
  const party = { ...primary, additionalModes: [local, lan] }
  assert.deepEqual(nativePartyModes(party).map(mode => mode.connection), ['online', 'local', 'wireless'])
  assert.equal(freeVersionBadge(party), 'Free on GOG · LAN')
  assert.equal(freeVersionBadge({ ...party, mod }), 'Free on GOG · LAN')
  const freeVersions = [{ store: 'Google Play', withAds: true }]
  assert.equal(freeVersionBadge({ ...primary, freeVersions }), 'Free with ads on Google Play · Online')
  assert.equal(freeVersionBadge({ ...party, mod, freeVersions }), 'Free with ads on Google Play · Online')
})

test('mod-only badges inherit the connection unless the mod specifies its own', () => {
  const mod = { minPlayers: 2, maxPlayers: 8, allPlayers: true, freeVersions: [{ store: 'itch', withAds: false }] }
  const party = { singleCopy: false, connection: 'remote', mod }
  assert.deepEqual(nativePartyModes(party), [])
  assert.equal(freeVersionBadge(party), 'Free on itch · Remote Play · Mod required')
  assert.equal(freeVersionBadge({ ...party, mod: { ...mod, connection: 'lan' } }), 'Free on itch · LAN · Mod required')
  assert.equal(freeVersionBadge({ ...party, mod: { ...mod, freeVersions: [] } }), undefined)
  assert.equal(freeVersionBadge({ solo: true, singleCopy: false }), undefined)
  assert.equal(freeVersionBadge(null), undefined)
})

test('owner labels and duplicate counts are shared per directory and reset on session changes', async () => {
  clearCatalog()
  const request = async () => Response.json([
    { steamId: '1', username: 'Alex' },
    { steamId: '2', username: 'Jane', nickname: 'Alex' },
    { steamId: '3', username: 'alex', nickname: '' },
    { steamId: '4', username: '' },
  ])
  const entries = await ownerLabels(request)
  const first = ownerIndex(entries)
  assert.equal(ownerIndex(await ownerLabels(request)), first)
  assert.deepEqual([...first.labels], [['1', 'Alex'], ['2', 'Alex'], ['3', 'alex'], ['4', '4']])
  assert.deepEqual([...first.counts], [['Alex', 2], ['alex', 1], ['4', 1]])
  assert.equal(ownerIndex(entries.slice(1)).counts.get('Alex'), 1)
  clearCatalog()
  assert.notEqual(ownerIndex(entries), first)
  assert.equal(ownerIndex(await ownerLabels(async () => Response.json([]))).labels.size, 0)
})

test('playtime uses compact minutes and hours in game details and merge previews', () => {
  assert.deepEqual([undefined, 0, 59, 60, 61].map(formatPlaytime), ['0m', '0m', '59m', '1h', '1h 1m'])
})

test('a single catalog change evicts aliases, owners, totals, filters and cards together', async () => {
  catalogChanged()
  let reads = 0
  const injected = async path => {
    reads++
    return path.includes('page=') ? response(path.includes('page=1') ? 34 : null) : Response.json([])
  }
  const read = () => Promise.all([
    catalogPage(injected, criteria(1)), ownerLabels(injected), readJson(injected, '/api/catalog/filters'),
    readJson(injected, '/api/Games/42'), readJson(injected, '/api/Games/by-id/abc'),
  ])
  await read()
  await read()
  assert.equal(reads, 5)
  assert.equal((await catalogPage(injected, criteria(2))).total, 34)
  catalogChanged()
  assert.equal((await catalogPage(injected, criteria(2))).total, null)
  await read()
  assert.equal(reads, 12)
})

test('late reads cannot resurrect totals, expired counts clear and failed reads can be retried', async t => {
  catalogChanged()
  t.mock.timers.enable({ apis: ['Date'], now: 42 })
  const stale = catalogPage(async () => response(999), criteria(1))
  catalogChanged()
  await stale
  const fetcher = async () => response(null)
  assert.equal((await catalogPage(fetcher, criteria(2))).total, null)
  await catalogPage(async () => response(88), criteria(1))
  t.mock.timers.tick(60_001)
  assert.equal((await catalogPage(fetcher, criteria(3))).total, null)
  const fail = async () => Response.json({ detail: 'unavailable' }, { status: 503 })
  await assert.rejects(ownerLabels(fail), { constructor: ApiError, status: 503, message: 'unavailable' })
  assert.deepEqual(await ownerLabels(async () => Response.json([])), [])
})
