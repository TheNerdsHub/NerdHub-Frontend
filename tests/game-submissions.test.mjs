import test from 'node:test'
import assert from 'node:assert/strict'
import { submissions, suggestionQuery } from '../src/lib/game-submissions.ts'

test('duplicate suggestions use only the current source, title, platform and positive provider ID', () => {
  assert.equal(suggestionQuery('manual', '  ', 'Windows', '200'), '')
  assert.equal(suggestionQuery('manual', ' C++ & Co ', ' Windows ', '200'), 'title=C%2B%2B+%26+Co&platform=Windows')
  assert.equal(suggestionQuery('steam', '', '', '200'), 'appId=200')
  assert.equal(suggestionQuery('igdb', 'Title', '', '123'), 'title=Title&igdbId=123')
  for (const invalid of ['', '0', '-1', '123a', '1.2', '1e3']) {
    assert.equal(suggestionQuery('steam', 'Title', '', invalid), 'title=Title')
  }
})

test('members use only submission endpoints, including provider searches and explicit owner opt-out', async t => {
  const urls = []
  const controller = new AbortController()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/session') return Response.json({ csrfToken: 'token' })
    urls.push(url)
    if (options.method === 'POST') {
      assert.deepEqual([...options.body], [['Name', 'New Game'], ['Platform', 'Arcade'], ['AddMe', 'false']])
      return Response.json({ name: 'New Game', id: 'new-id' })
    }
    assert.equal(options.signal, controller.signal)
    return Response.json([])
  })
  await submissions.options(controller.signal)
  await submissions.search('steam', 'A & B', controller.signal)
  await submissions.suggestions('title=A', controller.signal)
  const form = new FormData()
  form.set('Name', 'New Game')
  form.set('Platform', 'Arcade')
  form.set('AddMe', 'false')
  assert.equal((await submissions.create(form)).id, 'new-id')
  assert.deepEqual(urls, [
    '/api/Games/submissions', '/api/Games/submissions/search?provider=steam&title=A+%26+B',
    '/api/Games/submissions/suggestions?title=A', '/api/Games/submissions',
  ])
})
