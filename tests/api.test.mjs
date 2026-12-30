import assert from 'node:assert/strict'
import { test } from 'node:test'

let moduleVersion = 0

function apiModule() {
  return import(`../src/lib/api.ts?test=${++moduleVersion}`)
}

function mockRequests(t, ...results) {
  const previousWindow = globalThis.window
  globalThis.window = { __API_ROOT__: 'https://nerdhub.invalid///' }
  t.after(() => { globalThis.window = previousWindow })
  const fetch = t.mock.method(globalThis, 'fetch', async (...args) => {
    assert.ok(results.length, `Unexpected request to ${args[0]}`)
    const result = results.shift()
    if (result instanceof Error) throw result
    return typeof result === 'function' ? result(...args) : result
  })
  const requests = () => fetch.mock.calls.map(call => call.arguments)
  const headers = index => new Headers(requests()[index][1].headers)
  return { requests, headers }
}

const session = csrfToken => Response.json({ csrfToken })

test('the API client normalizes its base URL and forwards the caller signal', async t => {
  const { requests } = mockRequests(t, Response.json({ status: 'Ready' }))
  const { api } = await apiModule()
  const controller = new AbortController()
  controller.abort()
  assert.deepEqual(await api.get('/api/Version/ready', controller.signal), { status: 'Ready' })
  const [[url, options]] = requests()
  assert.equal(url, 'https://nerdhub.invalid/api/Version/ready')
  assert.equal(options.signal, controller.signal)
})

test('concurrent writes share the token request and DELETE accepts an empty response', async t => {
  const { requests, headers } = mockRequests(t, session('shared-token'),
    Response.json({ operationId: 'library' }), new Response(null, { status: 204 }))
  const { api } = await apiModule()
  const writes = [api.post('/api/update-jobs', { kind: 'libraries' }), api.delete('/api/Quotes/42')]
  assert.deepEqual(await Promise.all(writes), [{ operationId: 'library' }, undefined])
  assert.deepEqual(requests().map(([url]) => new URL(url).pathname),
    ['/api/session', '/api/update-jobs', '/api/Quotes/42'])
  assert.equal(headers(1).get('Content-Type'), 'application/json')
  assert.equal(headers(1).get('X-CSRF-TOKEN'), 'shared-token')
  assert.equal(headers(2).get('X-CSRF-TOKEN'), 'shared-token')
  assert.equal(headers(2).get('Content-Type'), null)
})

for (const status of [401, 400]) {
  test(`the next write acquires a fresh token after a stale session returns ${status}`, async t => {
    const failure = new Response('expired', {
      status, headers: status === 400 ? { 'X-NerdHub-CSRF': 'refresh' } : {},
    })
    const { requests, headers } = mockRequests(t, session('old'), failure, session('new'),
      Response.json({ operationId: 'fresh' }))
    const { api } = await apiModule()
    await assert.rejects(api.post('/api/update-jobs'), { status, message: 'expired' })
    assert.equal(requests().length, 2)
    assert.deepEqual(await api.post('/api/update-jobs'), { operationId: 'fresh' })
    assert.equal(headers(1).get('X-CSRF-TOKEN'), 'old')
    assert.equal(headers(3).get('X-CSRF-TOKEN'), 'new')
  })
}

for (const [label, type, body, message] of [
  ['problem detail', 'application/problem+json', '{"title":"generic","detail":"precise"}', 'precise'],
  ['JSON message', 'application/json', '{"message":"backend error"}', 'backend error'],
  ['JSON string', 'application/json', '"string error"', 'string error'],
  ['broken JSON', 'application/json', '{broken', 'GET /api/test failed (422)'],
  ['long plain text', 'text/plain', 'x'.repeat(400), 'x'.repeat(300)],
  ['HTML response', 'text/html', '<html>HTML response</html>', 'GET /api/test failed (422)'],
]) {
  test(`errors normalize ${label}`, async t => {
    mockRequests(t, new Response(body, { status: 422, headers: { 'Content-Type': type } }))
    const { api, HttpError } = await apiModule()
    await assert.rejects(api.get('/api/test'), { constructor: HttpError, status: 422, message })
  })
}

test('a failed CSRF request can be retried', async t => {
  const { headers } = mockRequests(t, new TypeError('offline'), session('retry'),
    Response.json({ operationId: 'retry' }))
  const { api } = await apiModule()
  await assert.rejects(api.post('/api/update-jobs'), { message: 'offline' })
  assert.deepEqual(await api.post('/api/update-jobs'), { operationId: 'retry' })
  assert.equal(headers(2).get('X-CSRF-TOKEN'), 'retry')
})

test('sign-out posts with a token and accepts an empty successful response', async t => {
  const { headers, requests } = mockRequests(t, session('signing-out'), new Response(null, { status: 200 }))
  const { api } = await apiModule()
  assert.equal(await api.postEmpty('/api/session/logout'), undefined)
  assert.equal(headers(1).get('X-CSRF-TOKEN'), 'signing-out')
  assert.equal(requests()[1][1].method, 'POST')
  assert.equal(requests()[1][1].body, undefined)
})

test('only a revalidated quote library for the same scope is reused, and clearing it invalidates pending reads', async t => {
  const { QuoteLibraryCache } = await import('../src/lib/quote-service.ts')
  const library = new QuoteLibraryCache()
  const params = new URLSearchParams({ search: 'test', groupBy: 'channel' })
  const { signal } = new AbortController()
  const response = () => Response.json({ items: [], groups: [], unfilteredTotal: 5 }, { headers: { ETag: 'W/"test"' } })
  const { requests, headers } = mockRequests(t, response, new Response(null, { status: 304 }), response,
    response, response, response, response)
  const first = await library.load(params, signal, false)
  assert.equal(await library.load(params, signal, false), first)
  assert.equal(headers(1).get('If-None-Match'), 'W/"test"')
  await library.load(params, signal, true)
  assert.equal(new URL(requests()[2][0]).pathname, '/api/Quotes/archived/library')
  assert.equal(headers(2).has('If-None-Match'), false)
  params.set('search', 'other')
  await library.load(params, signal, true)
  assert.equal(headers(3).has('If-None-Match'), false)
  const pending = library.load(params, signal, true)
  library.clear()
  await assert.rejects(pending, { name: 'AbortError' })
  await library.load(params, signal, true)
  assert.equal(headers(5).has('If-None-Match'), false)
  const controller = new AbortController()
  const canceled = library.load(params, controller.signal, false)
  controller.abort()
  await assert.rejects(canceled, { name: 'AbortError' })
})

test('game and quote adapters preserve string IDs, update scopes, and repeated filters', async t => {
  const result = () => Response.json({ items: [], total: null, hasMore: false })
  const empty = () => new Response(null, { status: 204 })
  const { requests, headers } = mockRequests(t, session('csrf'), ...Array(6).fill(result), ...Array.from({ length: 8 }, empty))
  const { gameService } = await import('../src/lib/game-service.ts')
  const { quoteService } = await import('../src/lib/quote-service.ts')
  await gameService.startUpdate(' 76561198000000001 , , 76561198000000002 ', true, [42])
  await gameService.startGameInfoUpdate(42)
  await gameService.startGameInfoUpdate()
  await gameService.startPriceUpdate()
  const { signal } = new AbortController()
  const query = new URLSearchParams([['persons', 'A&B'], ['persons', '雪'], ['includeTotal', 'false']])
  await quoteService.getPage(query, signal)
  await gameService.getProgress('job', signal)
  await gameService.deleteGame(42)
  const id = '0123456789abcdef01234567'
  const partyPlay = { minPlayers: 2, maxPlayers: 4, singleCopy: true, mod: { maxPlayers: 10, allPlayers: false } }
  await gameService.setPartyPlay(id, partyPlay, 0)
  await gameService.setPartyPlay(id, null, 1)
  const ownerLinks = [{ steamId: '76561198000000001', platform: 'Epic Games Store' }]
  await gameService.editDetails(id, { ownerLinks }, 2)
  await gameService.editDetails(id, { notes: 'Play with friends.' }, 3)
  await gameService.editDetails(id, { ownerLinks: [] }, 4)
  const alt = '76561198000000002'
  await gameService.setPrimarySteamAccount(alt, '76561198000000001')
  await gameService.setPrimarySteamAccount(alt, null)
  assert.equal(new URL(requests()[7][0]).pathname, '/api/Games/42')
  assert.equal(requests()[7][1].method, 'DELETE')
  assert.deepEqual(requests().slice(1, 5).map(([, options]) => JSON.parse(options.body)), [
    { kind: 'libraries', steamIds: ['76561198000000001', '76561198000000002'], overrideExisting: true, appIds: [42] },
    { kind: 'metadata', appIds: [42] }, { kind: 'metadata', appIds: [] }, { kind: 'prices', batchSize: 400 },
  ])
  const quotes = new URL(requests()[5][0])
  assert.equal(quotes.pathname, '/api/Quotes/page')
  assert.deepEqual(quotes.searchParams.getAll('persons'), ['A&B', '雪'])
  assert.equal(requests()[5][1].signal, signal)
  assert.equal(requests()[6][0], 'https://nerdhub.invalid/api/update-jobs/job')
  for (const index of [8, 9]) {
    assert.equal(new URL(requests()[index][0]).pathname, `/api/Games/by-id/${id}/party-play`)
    assert.equal(requests()[index][1].method, 'POST')
    assert.equal(headers(index).get('X-CSRF-TOKEN'), 'csrf')
    assert.equal(headers(index).get('Content-Type'), 'application/json')
  }
  assert.deepEqual(JSON.parse(requests()[8][1].body), { partyPlay, expectedRevision: 0 })
  assert.deepEqual(JSON.parse(requests()[9][1].body), { partyPlay: null, expectedRevision: 1 })
  assert.deepEqual(requests().slice(10, 13).map(([url, options]) => {
    assert.equal(new URL(url).pathname, `/api/Games/by-id/${id}/details`)
    assert.equal(options.method, 'POST')
    assert.equal(new Headers(options.headers).get('X-CSRF-TOKEN'), 'csrf')
    return JSON.parse(options.body)
  }), [{ ownerLinks, expectedRevision: 2 }, { notes: 'Play with friends.', expectedRevision: 3 }, { ownerLinks: [], expectedRevision: 4 }])
  assert.deepEqual(requests().slice(13).map(([url, options]) => {
    assert.equal(new URL(url).pathname, `/api/Games/accounts/${alt}/primary`)
    assert.equal(options.method, 'PUT')
    assert.equal(new Headers(options.headers).get('X-CSRF-TOKEN'), 'csrf')
    return JSON.parse(options.body)
  }), [{ primarySteamId: '76561198000000001' }, { primarySteamId: null }])
})

test('admin account writes preserve reviewed identifiers, empty fields and exact provider IDs', async t => {
  const { gameService } = await import('../src/lib/game-service.ts')
  const writes = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path === '/api/session') return Response.json({ csrfToken: 'token' })
    writes.push(JSON.parse(options.body))
    return Response.json({ message: 'Saved' })
  })
  const username = 'Name'
  const steamId = '76561198000000001'
  const discordId = '18446744073709551615'
  const before = { steamId: null, username, discordId, canLinkAsAlt: false }
  const edit = { steamId, username, discordId, nickname: 'Updated' }
  await gameService.addOrUpdateUserMapping(edit, before)
  await gameService.addOrUpdateUserMapping(edit, null)
  const alternate = { steamId: '76561198000000002', username: 'Alt' }
  await gameService.setPrimarySteamAccount(alternate.steamId, steamId, alternate, edit)
  const empty = { primarySteamId: null, nickname: null }
  assert.deepEqual(writes, [
    { ...edit, expected: { steamId: null, username, discordId, ...empty } },
    { ...edit, createOnly: true },
    { primarySteamId: steamId, expected: { ...alternate, discordId: null, ...empty },
      expectedPrimary: { ...edit, primarySteamId: null } },
  ])
})

test('admin catalog searches include unpriced games and exclude partial ID matches', async t => {
  const games = [{ appid: 1234, name: 'Captain' }]
  const result = () => Response.json({ items: games, total: null, hasMore: true })
  const { requests } = mockRequests(t, result, result, result)
  const { gameService } = await import('../src/lib/game-service.ts')
  assert.deepEqual(await gameService.searchCatalog('123', 1), { items: [], total: 0, hasMore: false })
  assert.deepEqual((await gameService.searchCatalog('1234', 1)).items, games)
  assert.equal((await gameService.searchCatalog('Captain', 2)).hasMore, true)
  const params = new URL(requests()[2][0]).searchParams
  assert.equal(params.get('hideNoPrice'), 'false')
  assert.equal(params.get('page'), '2')
})

test('conditional board reads reuse the current view on a bodyless 304', async t => {
  const tag = 'W/"board-42-1"'
  const { headers } = mockRequests(t, Response.json({ revision: 1 }, { headers: { ETag: tag } }),
    new Response(null, { status: 304 }), new Response(null, { status: 404 }))
  const { api } = await apiModule()
  const path = '/api/brackets/test'
  const first = await api.conditional(path)
  assert.equal(first.data.revision, 1)
  assert.equal(first.tag, tag)
  assert.deepEqual(await api.conditional(path, first.tag), { data: null, tag })
  assert.equal(headers(1).get('If-None-Match'), tag)
  await assert.rejects(api.conditional(path, tag), { status: 404 })
})
