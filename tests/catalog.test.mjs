import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalogChanged, catalogCriteria, catalogPage, gameHref, ownerLabels, readJson, ApiError } from '../src/lib/catalog.ts'

const criteria = page => catalogCriteria(new URL('https://test.invalid/games?page=' + page))
const response = total => Response.json({ items: [], hasMore: true, total })

test('card links preserve the chosen edition while sharing canonical and manual fallbacks', () => {
  assert.equal(gameHref({ id: 'a', appid: 30, matchedAppId: 40 }), '/games/40')
  assert.equal(gameHref({ id: 'a', appid: 30 }), '/games/30')
  assert.equal(gameHref({ id: 'a', appid: null }), '/games/a')
  assert.equal(gameHref({ appid: null }), null)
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
