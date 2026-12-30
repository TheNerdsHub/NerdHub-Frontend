import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expiredQuoteHref, QuotePreferences } from '../src/lib/quote-preferences.ts'
import { readQuoteFilters } from '../src/lib/quotes.ts'

const member = { loginEnabled: true, user: {}, sessionId: 'first' }
const open = { loginEnabled: false, user: null }
const display = { sort: 'submitter', descending: false }
const empty = { ...display, search: '', persons: [], speakerGroups: [], submitters: [], channels: [], from: '', through: '' }
const search = {
  ...display, search: 'private search', persons: ['Alice'], speakerGroups: [], submitters: ['Bob'],
  channels: ['lounge'], from: '2024-04-03', through: '2024-04-07',
}

function storage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
}

function browser(t) {
  const previous = globalThis.window
  t.after(() => { globalThis.window = previous })
  return globalThis.window = { localStorage: storage(), sessionStorage: storage() }
}

function start(session) {
  const prefs = new QuotePreferences()
  prefs.start(session)
  return prefs
}

test('a tab remembers searches for one login and shares only sorting with other tabs', t => {
  const tab = browser(t)
  const grouped = { ...search, speakerGroups: ['group-id'] }
  start(member).save(grouped)
  assert.deepEqual(start(member).restore(), grouped)
  assert.equal(tab.localStorage.getItem('nerdhub-quotes'), null)
  globalThis.window = { localStorage: tab.localStorage, sessionStorage: storage() }
  assert.deepEqual(start(member).restore(), empty)
  globalThis.window = tab
  assert.deepEqual(start({ ...member, sessionId: 'second' }).restore(), empty)
  assert.deepEqual(start(member).restore(), empty)
})

test('private fields migrate only for an established session and are cleared on logout', t => {
  const { localStorage, sessionStorage } = browser(t)
  const legacy = {
    quotesPage_search: search.search, quotesPage_selectedPersons: search.persons,
    quotesPage_selectedSubmitters: search.submitters, quotesPage_selectedChannels: search.channels,
    quotesPage_dateFrom: search.from, quotesPage_dateTo: search.through,
  }
  start(member)
  localStorage.setItem('quotesPage_sortBy', JSON.stringify(display.sort))
  localStorage.setItem('quotesPage_sortDirection', JSON.stringify('asc'))
  for (const [key, value] of Object.entries(legacy)) localStorage.setItem(key, JSON.stringify(value))
  const prefs = start(member)
  assert.deepEqual(prefs.restore(), search)
  for (const key of Object.keys(legacy)) assert.equal(localStorage.getItem(key), null)
  localStorage.setItem('nerdhub-quotes', JSON.stringify(search))
  for (const [key, value] of Object.entries(legacy)) localStorage.setItem(key, JSON.stringify(value))
  prefs.clear()
  for (const key of ['nerdhub-quotes', ...Object.keys(legacy)]) assert.equal(localStorage.getItem(key), null)
  assert.equal(sessionStorage.getItem('nerdhub-quotes'), null)
  assert.deepEqual(start(member).restore(), empty)
})

test('a new login keeps old sorting without claiming a previous browser user’s private search', t => {
  const { localStorage } = browser(t)
  localStorage.setItem('nerdhub-quotes', JSON.stringify(search))
  localStorage.setItem('quotesPage_search', JSON.stringify('another member'))
  assert.deepEqual(start(member).restore(), empty)
  assert.equal(localStorage.getItem('nerdhub-quotes'), null)
  assert.equal(localStorage.getItem('quotesPage_search'), null)
})

test('open installations migrate saved filters but never carry them into a personal session', t => {
  const { localStorage } = browser(t)
  localStorage.setItem('nerdhub-quotes', JSON.stringify(search))
  assert.deepEqual(start(open).restore(), search)
  assert.deepEqual(start(open).restore(), search)
  assert.deepEqual(start(member).restore(), empty)
})

test('a guest or a login without a session ID cannot save or recover private fields', t => {
  const { sessionStorage } = browser(t)
  for (const user of [null, {}]) {
    start(member).save(search)
    const prefs = start({ loginEnabled: true, user })
    prefs.save(search)
    assert.deepEqual(prefs.restore(), empty)
    assert.equal(sessionStorage.getItem('nerdhub-quotes'), null)
  }
})

test('blocked storage leaves link filters usable and cannot restore a previous login', t => {
  const tab = browser(t)
  start(member).save(search)
  Object.defineProperty(tab, 'sessionStorage', { get() { throw Error('blocked') } })
  const prefs = start(member)
  assert.deepEqual(prefs.restore(), empty)
  prefs.save(search)
  assert.deepEqual(start(member).restore(), empty)
  assert.equal(readQuoteFilters(new URLSearchParams('q=shared'), prefs.restore()).search, 'shared')
  Object.defineProperty(tab, 'localStorage', { get() { throw Error('blocked') } })
  assert.doesNotThrow(() => prefs.clear())
  assert.equal(start(member).restore().search, '')
})

test('a generated history entry survives reload only while the same login is active', t => {
  browser(t)
  const { historyState } = start(member)
  assert.equal(start(member).staleSearch(historyState), false)
  const next = start({ ...member, sessionId: 'second' })
  assert.equal(next.staleSearch(historyState), true)
  assert.equal(next.staleSearch({}), false)
  next.clear()
  assert.equal(next.staleSearch(historyState), true)
})

test('only an expired quote page loses its search, repeated facets, dates and identifiers', () => {
  const url = new URL('https://example.test/quotes/?view=kanban&q=secret&persons=Alice&persons=Bob&speakerGroups=id&submitters=Jo' +
    '&channels=lounge&from=2024-04-03&through=2024-04-07&guildId=old&quote=id&groupBy=channel&sort=submitter#content')
  assert.equal(expiredQuoteHref(url), '/quotes/?view=kanban&groupBy=channel&sort=submitter#content')
  assert.equal(url.searchParams.get('q'), 'secret')
  assert.equal(expiredQuoteHref(new URL('https://example.test/quotes?view=table')), undefined)
  assert.equal(expiredQuoteHref(new URL('https://example.test/games?q=public')), undefined)
})
