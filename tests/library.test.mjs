import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatQuote, groupQuotes, quoteRequest, readQuoteFilters, readQuoteGroup, writeQuoteFilters } from '../src/lib/quotes.ts'
import { libraryAppIds, jobPollDelay } from '../src/lib/jobs.ts'
import { getPreference, savePreference } from '../src/lib/preferences.ts'

test('quote listing preserves independent repeated facets and local date boundaries', () => {
  process.env.TZ = 'America/Chicago'
  const params = new URLSearchParams(quoteRequest({
    sort: 'submitter', descending: false, search: 'A & 雪',
    persons: ['Bob', 'Alice'], speakerGroups: ['two', 'one'], submitters: ['Carol'], channels: ['lounge'],
    from: '2024-03-10', through: '2024-03-10',
  }, 'quotedPersons'))
  assert.equal(params.has('page'), false)
  assert.equal(params.get('groupBy'), 'quotedPersons')
  assert.equal(params.has('includeTotal'), false)
  assert.equal(params.get('descending'), 'false')
  assert.equal(params.get('search'), 'A & 雪')
  assert.deepEqual(params.getAll('persons'), ['Alice', 'Bob'])
  assert.deepEqual(params.getAll('speakerGroups'), ['one', 'two'])
  assert.equal(params.get('from'), '2024-03-10T06:00:00.000Z')
  assert.equal(params.get('before'), '2024-03-11T05:00:00.000Z')
})

test('quote groups deduplicate names and provide fallback groups for incomplete records', () => {
  const first = { quotedPersons: ['Alice', 'Bob', 'Alice'], submitter: 'Charlie', channelName: 'Lounge' }
  const second = { quotedPersons: [], submitter: 'Charlie' }
  assert.deepEqual(groupQuotes([first, second], 'quotedPersons'), [
    ['Alice', [first]], ['Bob', [first]], ['Unknown', [second]],
  ])
  assert.deepEqual(groupQuotes([first, second], 'channel'), [['Lounge', [first]], ['Unknown Channel', [second]]])
  assert.deepEqual(groupQuotes([first, second], 'submitter'), [['Charlie', [first, second]]])
  assert.deepEqual(groupQuotes([first], 'quotedPersons', true), [['Alice, Bob', [first]]])
})

test('a conversation is rendered once for each group assigned by the server across batches', () => {
  const a = { id: 'a', quotedPersons: ['Alice', 'Bob'], group: { label: 'Bob', total: 2 } }
  const b = { id: 'b', quotedPersons: ['Bob'], group: { label: 'Bob', total: 2 } }
  const c = { ...a, group: { label: 'Alice', total: 1 } }
  assert.deepEqual(groupQuotes([a, b], 'quotedPersons'), [['Bob', [a, b]]])
  assert.deepEqual(groupQuotes([a, b, c], 'quotedPersons'), [['Bob', [a, b]], ['Alice', [c]]])
})

test('a scoped library job accepts only positive integral App IDs', () => {
  assert.deepEqual(libraryAppIds(' 200, 2147483647'), [200, 2147483647])
  assert.equal(libraryAppIds('   '), undefined)
  for (const invalid of ['42oops', '0', '-2', '2147483648', '20,,30', '2e3', '１２']) {
    assert.throws(() => libraryAppIds(invalid), /App IDs must be positive whole numbers/)
  }
  assert.equal(jobPollDelay(), 2000)
  assert.equal(jobPollDelay(1), 2000)
  assert.equal(jobPollDelay(9), 9000)
})

test('preferences share JSON storage with the previous frontend and tolerate unavailable storage', t => {
  const saved = new Map([['nerdhub-update-Sync', '"existing-operation"'], ['corrupted', 'x']])
  t.mock.method(saved, 'set')
  const oldWindow = globalThis.window
  globalThis.window = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, val) => saved.set(key, val) } }
  try {
    assert.equal(getPreference('nerdhub-update-Sync', ''), 'existing-operation')
    assert.equal(getPreference('corrupted', 'fallback'), 'fallback')
    savePreference('filters', ['a', 'b'])
    assert.deepEqual(getPreference('filters', []), ['a', 'b'])
    globalThis.window = { get localStorage() { throw new Error('unavailable') } }
    assert.equal(getPreference('filters', 'fallback'), 'fallback')
    assert.doesNotThrow(() => savePreference('filters', []))
  } finally {
    globalThis.window = oldWindow
  }
})

test('quote text preserves dialogue lines and wraps plain text once', () => {
  const dialogue = 'Scout: "Ready?"\nMage: "Always."'
  assert.equal(formatQuote(dialogue), dialogue)
  assert.equal(formatQuote('Ready?'), '"Ready?"')
  assert.equal(formatQuote('"Ready?"'), '"Ready?"')
  assert.equal(formatQuote('“Ready?”'), '“Ready?”')
})

test('old server filters are ignored while channels are preserved', () => {
  const url = new URLSearchParams('guildId=200000000000000001&channels=lounge')
  const filters = readQuoteFilters(url, {})
  const saved = readQuoteFilters(new URLSearchParams(), { ...filters, guildId: 'legacy' })
  assert.equal(new URLSearchParams(quoteRequest(saved)).has('guildId'), false)
  writeQuoteFilters(url, filters)
  assert.equal(url.toString(), 'channels=lounge')
  assert.equal(new URLSearchParams(quoteRequest(filters)).has('guildId'), false)
})

test('shared quote groups take precedence over local filters and round trip through the URL', () => {
  const saved = readQuoteFilters(new URLSearchParams('q=local&channels=news'), {})
  const filters = readQuoteFilters(new URLSearchParams('sort=submitter&descending=false&channels=quotes&speakerGroups=id&persons=Alice'), {})
  for (const group of ['quotedPersons', 'submitter', 'channel']) {
    const url = new URLSearchParams('view=kanban&groupBy=old')
    writeQuoteFilters(url, filters, group)
    assert.equal(url.get('view'), 'kanban')
    assert.deepEqual(url.getAll('groupBy'), [group])
    assert.equal(readQuoteGroup(url), group)
    assert.deepEqual(readQuoteFilters(url, saved), filters)
    writeQuoteFilters(url, { ...filters, sort: 'quoteCount' }, group)
    assert.equal(readQuoteGroup(url), 'quotedPersons')
  }
  for (const legacy of ['', 'view=table', 'groupBy=unsupported', 'quote=abc']) {
    assert.equal(readQuoteGroup(new URLSearchParams(legacy)), 'quotedPersons')
  }
  assert.equal(readQuoteFilters(new URLSearchParams('view=kanban'), saved), saved)
  assert.equal(readQuoteFilters(new URLSearchParams('view=kanban&groupBy=channel'), saved).search, '')
})
