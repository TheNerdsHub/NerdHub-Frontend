import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gameService } from '../src/lib/game-service.ts'
import {
  availabilityChanges, availabilityTarget, steamIgdbChanges, steamIgdbQueue, steamIgdbReview, steamIgdbStatus,
} from '../src/lib/jobs.ts'

const gameId = '671ad0000000000000000002'

test('Steam matching requests use the edition ID or the missing matches queue, never an App ID filter', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/session') return Response.json({ csrfToken: 'test-token' })
    requests.push([url, options.method, options.body && JSON.parse(options.body)])
    return Response.json({ operationId: 'match' })
  })
  await gameService.matchSteamIgdb()
  await gameService.matchSteamIgdb(gameId)
  await gameService.getUnlinkedGames(2, 'steam-igdb', 'name')
  assert.deepEqual(requests, [
    ['/api/update-jobs', 'POST', { kind: 'steam-igdb' }],
    ['/api/update-jobs', 'POST', { kind: 'steam-igdb', gameId }],
    ['/api/Games/metadata/unlinked?page=2&queue=steam-igdb&sort=name', undefined, undefined],
  ])
})

test('a scheduled Steam match cannot inherit a storefront filter or widen a cleared edition choice', () => {
  assert.deepEqual(availabilityTarget('all', gameId, true), {})
  assert.deepEqual(availabilityTarget('edition', gameId, true), { gameId })
  assert.equal(availabilityTarget('missing', gameId, true), null)
  assert.equal(availabilityTarget('edition', '', true), null)
  assert.equal(availabilityTarget('edition', '42', true), null)
})

test('review links open the specific Steam edition and never accept App IDs or arbitrary URLs', () => {
  assert.equal(steamIgdbQueue, '/admin?section=games&tool=matches&queue=steam-igdb')
  assert.equal(steamIgdbReview(gameId.toUpperCase()), '/games/' + gameId + '?review=igdb')
  for (const invalid of ['', '42', '../admin', gameId + '?review=other', 'javascript:alert(1)'])
    assert.equal(steamIgdbReview(invalid), undefined)
})

test('the Steam report preserves all five outcomes and only displays validated edition and candidate IDs', () => {
  const statuses = ['linked', 'ambiguous', 'duplicate', 'unmatched', 'failed']
  const rows = statuses.map((status, index) => ({
    gameId, status, name: 'Pavilion', appId: 42, igdbIds: [[17], [17, 18], [19], [], []][index],
  }))
  const invalid = [
    { gameId: '../profile' }, { status: 'constructor' }, { appId: null }, { appId: 1.5 },
    { igdbIds: [0] }, { igdbIds: ['17'] }, { igdbIds: [Number.MAX_SAFE_INTEGER + 1] },
  ].map(fields => ({ ...rows[0], ...fields }))
  const report = { checked: 5, linked: 1, changes: [...rows, null, ...invalid] }
  assert.deepEqual(steamIgdbChanges(report), rows)
  assert.deepEqual(availabilityChanges(report), [])
  assert.deepEqual(steamIgdbChanges({ newStores: 1, changes: rows }), [])
  const unchecked = steamIgdbStatus(null)
  assert.equal(steamIgdbStatus('constructor'), unchecked)
  assert.equal(new Set([...statuses.map(steamIgdbStatus), unchecked]).size, 6)
})
