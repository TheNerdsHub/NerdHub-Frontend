import test from 'node:test'
import assert from 'node:assert/strict'
import { draft, profiles } from '../src/lib/profile.ts'

test('only explicit visibility choices travel with trimmed display handles', async t => {
  const source = { displayName: ' Player ', platforms: {
    steam: { username: ' Person ', shared: true }, discord: { url: 'https://example.org' },
  } }
  const form = draft(source, [{ id: 'steam' }, { id: 'discord' }, { id: 'epic' }], 9)
  assert.deepEqual(form.platforms.map(field => field.shared), [true, false, false])
  form.platforms[0].shared = false
  form.platforms[1].shared = true
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/session') return Response.json({ csrfToken: 'fixture' })
    assert.equal(url, '/api/profile')
    assert.ok(options.headers.get('X-CSRF-TOKEN'))
    return Response.json(JSON.parse(options.body))
  })
  const body = await profiles.save(1, form)
  assert.deepEqual(body, {
    revision: 1, displayName: 'Player', platformRevision: 9, makeAllPrivate: false,
    platforms: {
      steam: { username: 'Person', url: null, shared: false },
      discord: { username: null, url: 'https://example.org', shared: true },
      epic: { username: null, url: null, shared: false },
    },
  })
  assert.equal(source.platforms.steam.shared, true)
  form.makeAllPrivate = true
  form.platforms.forEach(field => field.shared = false)
  assert.equal((await profiles.save(1, form)).makeAllPrivate, true)
  form.platforms[1].shared = true
  const reselected = await profiles.save(1, form)
  assert.equal(reselected.clearHiddenShares, true)
  assert.equal(reselected.makeAllPrivate, undefined)
  assert.equal(reselected.platforms.discord.shared, true)
})
