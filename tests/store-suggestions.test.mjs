import { test } from 'node:test'
import assert from 'node:assert/strict'
import { remainingStores } from '../src/lib/store-suggestions.ts'

test('reviewing suggestions respects aliases, draft links, hidden stores and explicit exclusions', () => {
  const entries = ['steam', 'epic', 'playstation', 'xbox', 'gog'].map(id => ({
    id, name: id, aliases: id === 'epic' ? ['Epic Games Store'] : [], rules: [], store: true,
    hidden: id === 'steam', retired: id === 'xbox',
  }))
  const links = entries.map(store => ({ storeId: store.id, name: store.name, url: 'https://example.test/' + store.id }))
  const review = { title: 'Example', candidates: links, searches: links }
  const existing = [{ name: 'Epic Games Store' }]
  const available = remainingStores(review, entries, existing, ['playstation'])
  assert.deepEqual(available, { candidates: [links[4]], searches: [links[4]] })
  existing.push({ name: 'GOG' })
  assert.deepEqual(remainingStores(review, entries, existing, ['playstation']), { candidates: [], searches: [] })
  assert.equal(review.candidates.length, 5)
})
