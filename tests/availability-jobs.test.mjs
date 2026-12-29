import { test } from 'node:test'
import assert from 'node:assert/strict'
import { availabilityChanges, availabilityTarget } from '../src/lib/jobs.ts'

const id = '000000000000000000000001'

test('changing the availability target clears unrelated filters and never broadens an incomplete choice', () => {
  assert.deepEqual(availabilityTarget('all', id), {})
  assert.deepEqual(availabilityTarget('missing', id), { missingOnly: true })
  assert.deepEqual(availabilityTarget('edition', id), { gameId: id })
  for (const invalid of ['', '42', id + '/cover', 'z'.repeat(24)])
    assert.equal(availabilityTarget('edition', invalid), null)
})

test('availability review links only target edition IDs from a store report', () => {
  const added = { gameId: id, name: 'Pavilion', added: ['Nintendo', 'App Store'] }
  const issue = { gameId: id, name: 'Glass Forest', added: [], issue: 'Conflicting products' }
  assert.deepEqual(availabilityChanges({ changes: [added] }), [])
  assert.deepEqual(availabilityChanges({ newStores: 0 }), [])
  assert.deepEqual(availabilityChanges({ newStores: 2, changes: [added, null, issue,
    { ...added, gameId: '../profile' }, { ...added, added: [null] }] }), [added, issue])
})
