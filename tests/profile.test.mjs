import test from 'node:test'
import assert from 'node:assert/strict'
import { draft, profiles } from '../src/lib/profile.ts'

test('profile URL inputs follow stable platform IDs and keep existing links editable', () => {
  const handles = ['epic', 'ubisoft', 'battlenet', 'riot', 'playstation', 'nintendo', 'meta', 'plex']
  const links = ['steam', 'xbox', 'gog', 'discord', 'custom']
  const fields = [...handles, ...links].map(id => ({ id, name: 'Renamed' }))
  const profile = { displayName: 'Player', platforms: {} }
  const form = draft(profile, fields, 1)
  assert.deepEqual(form.platforms.filter(item => item.showUrl).map(item => item.key), links)
  profile.platforms.plex = { url: 'https://example.org/old' }
  const plex = draft(profile, fields, 1).platforms.find(item => item.key === 'plex')
  assert.equal(plex.showUrl, true)
  assert.equal(plex.url, profile.platforms.plex.url)
  plex.url = ''
  assert.equal(plex.showUrl, true)
})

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
