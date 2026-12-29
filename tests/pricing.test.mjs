import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalogCriteria, catalogPage, clearCatalog, ownerLabels, priceText, readJson, watchCatalog } from '../src/lib/catalog.ts'
import { money, targetAmount } from '../src/lib/wishlist.ts'

test('targets accept exact hundredths at both ends of the permitted range', () => {
  for (const [value, expected] of [['0', 0], ['.05', 5], ['0.29', 29], ['0007.5', 750],
    ['999999.99', 99_999_999], ['1000000.00', 100_000_000]]) {
    assert.equal(targetAmount(value), expected)
  }
  for (const value of ['', '.', '000.', '-1', '0.001', '1000000.01', '1.000000000000000001', '1e-9', 'NaN']) {
    assert.equal(targetAmount(value), null)
  }
})

test('a fractional target remains distinguishable in currencies without fractional display', () => {
  assert.notEqual(money(99_999, 'JPY'), money(100_000, 'JPY'))
  for (const [amount, currency] of [[148_000, 'JPY'], [1_999, 'USD'], [500, 'CAD']]) {
    const expected = new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount / 100)
    assert.equal(money(amount, currency), expected)
  }
})

test('a failed refresh, unavailable price and last-known offer have distinct labels', () => {
  const game = { isFree: true, priceOverview: { final: 999, currency: 'USD', finalFormatted: '$9.99' } }
  const label = status => priceText({ ...game, priceObservation: { status } })
  assert.equal(label('failed'), 'Price check failed')
  assert.equal(label('stale'), '$9.99 · Last known')
  assert.equal(label('unavailable'), 'Unavailable')
  assert.equal(label('free'), 'Free')
})

test('offer expiry refreshes sale counts and cards while preserving unrelated cached owner lists', async t => {
  clearCatalog()
  t.after(clearCatalog)
  t.mock.timers.enable({ apis: ['Date'], now: 50_000 })
  const criteria = catalogCriteria(new URL('https://test.invalid/games?onlyOnSale=true&page=2'))
  let owners = 0
  const countRequests = []
  const request = async path => {
    if (path === '/api/catalog/owners') { owners++; return Response.json([]) }
    countRequests.push(new URL(path, 'https://test.invalid').searchParams.get('includeTotal'))
    return Response.json({ total: 80, items: [{ priceExpiry: new Date(102_000).toISOString() }] },
      { headers: { Date: new Date(100_000).toUTCString() } })
  }
  const visit = () => Promise.all([catalogPage(request, criteria), ownerLabels(request)])
  await visit()
  t.mock.timers.tick(1_999)
  await visit()
  await visit()
  // A deep link needs totals on its initial load. Further visits reuse the
  // known total and the response cached for includeTotal=false.
  assert.deepEqual(countRequests, ['true', 'false'])
  t.mock.timers.tick(1)
  await visit()
  assert.deepEqual(countRequests, ['true', 'false', 'true'])
  assert.equal(owners, 1)
})

test('visible catalog expiry refreshes once and a background tab catches up on focus', async t => {
  clearCatalog()
  const previous = { window: globalThis.window, document: globalThis.document }
  globalThis.document = new EventTarget()
  globalThis.window = new EventTarget()
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 1_000 })
  let refreshes = 0
  const stop = watchCatalog(() => refreshes++, () => true)
  t.after(() => { stop(); clearCatalog(); Object.assign(globalThis, previous) })
  const offer = expiry => ({ offer: { expiry: new Date(expiry).toISOString() } })
  const detail = () => readJson(async () => Response.json({ listings: [offer(900), offer(3_000), offer(2_000)] }), '/api/Games/42')
  await detail()
  t.mock.timers.tick(999)
  assert.equal(refreshes, 0)
  t.mock.timers.tick(1)
  assert.equal(refreshes, 1)
  await detail()
  document.hidden = true
  t.mock.timers.tick(1_000)
  assert.equal(refreshes, 1)
  document.hidden = false
  window.dispatchEvent(new Event('focus'))
  window.dispatchEvent(new Event('focus'))
  assert.equal(refreshes, 2)
  await readJson(async () => Response.json([{ priceExpiry: new Date(4_000).toISOString() }]), '/api/catalog/featured')
  clearCatalog()
  t.mock.timers.tick(1_000)
  assert.equal(refreshes, 2)
})
