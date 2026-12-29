import assert from 'node:assert/strict'
import { test } from 'node:test'
import { priceText } from '../src/lib/catalog.ts'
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
