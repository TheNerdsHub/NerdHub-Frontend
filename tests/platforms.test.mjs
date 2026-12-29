import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aliases, cardLabel, choices, findPlatform, spelling, steamStore } from '../src/lib/platforms.ts'
import { draft, linkError } from '../src/lib/profile.ts'
import { editionLabel } from '../src/lib/game-service.ts'

const entry = { id: 'pc', name: 'Windows', aliases: ['PC (Windows)'], rules: [], platform: true, system: true, cardLabel: 'PC', order: 2 }
const library = { id: 'xbox', name: 'Xbox', source: true, aliases: ['Xbox app'], rules: [], order: 1 }
const social = { id: 'service', name: 'Friends', aliases: [], rules: [], showOnProfile: true, order: 3, hidden: true }

test('card labels, ordered choices, aliases and services use the current registry', () => {
  const entries = [entry, social, library]
  assert.equal(cardLabel(entries, 'PC (Windows)'), 'PC')
  assert.equal(findPlatform(entries, 'PC (Windows)', 'system').name, 'Windows')
  assert.equal(findPlatform(entries, 'Xbox', 'platform'), undefined)
  assert.equal(spelling(aliases(library, 'copy')[0]), spelling('X-Box_App'))
  assert.deepEqual(choices(entries, 'copy'), [library, entry])
  assert.deepEqual(choices(entries, 'profile'), [social])
  assert.deepEqual(choices([{ ...social, retired: true }], 'profile'), [])
  assert.deepEqual(choices([], 'system'), [])
})

test('party editions distinguish the platform from the library shown in the admin review', () => {
  const edition = { name: 'Imported', platformName: 'PC (Windows)', librarySource: 'Xbox app' }
  assert.equal(editionLabel(edition, [entry, library]), 'Imported · PC')
  assert.equal(editionLabel(edition, [entry, library], true), 'Imported · PC · From Xbox')
  assert.equal(editionLabel({ ...edition, appid: 42 }, [{ id: 'steam', name: 'Renamed' }]), 'Imported · Renamed 42')
})

test('native store links bind to the provider ID and use editable labels', () => {
  const platform = { ...library, id: 'steam', name: 'Steam renamed', store: true, group: 'Desktop' }
  assert.equal(steamStore([], 550), undefined)
  assert.deepEqual(steamStore([platform], 550), {
    storeId: 'steam', name: platform.name, group: 'Desktop', priority: 1, url: 'https://store.steampowered.com/app/550',
  })
})

test('generic searches ignore platform-specific rules and match the configured role labels', () => {
  const custom = { ...entry, store: true, storeLabel: 'Site', systemLabel: 'Device',
    rules: [{ role: 'store', alias: 'Scoped', platformId: 'xbox' }, { role: 'source', alias: 'Other' }] }
  assert.deepEqual(aliases(custom, 'store'), ['PC (Windows)', 'Site'])
  assert.equal(findPlatform([custom], 'Scoped', 'store'), undefined)
  assert.equal(findPlatform([custom], 'Site', 'store'), custom)
  assert.equal(findPlatform([custom], 'Device', 'system'), custom)
  assert.equal(findPlatform([custom], 'Site', 'platform'), undefined)
})

test('profile drafts preserve leading zeros, punctuation and separate URL validation', () => {
  const profile = { displayName: 'Player', platforms: { service: { username: '0001-01#42' } } }
  const form = draft(profile, [social], 42)
  assert.equal(form.platformRevision, 42)
  assert.equal(form.platforms[0].username, '0001-01#42')
  assert.equal(form.platforms[0].url, '')
  assert.equal(linkError('https://example.com/member'), '')
  assert.ok(linkError('javascript:alert(1)'))
  assert.ok(linkError('https://name:pass@example.com'))
})

test('remapping an imported alias preserves other roles and never changes an import ID', async () => {
  const { emptyEntry, remap, stableId, list } = await import('../src/lib/platform-admin.ts')
  const shared = { ...emptyEntry(), id: 'shared', name: 'Original Store', aliases: ['Source'], source: true, store: true }
  const copy = { ...emptyEntry(), id: 'copy', name: 'Copy', source: true }
  const imported = { label: 'Source', role: 'source', entryId: 'shared' }
  const [first, second] = remap([shared, copy], imported, 'copy', null)
  assert.deepEqual(first.aliases, [])
  assert.deepEqual(first.rules.map(rule => rule.role).sort(), ['platform', 'store'])
  assert.deepEqual(second.rules, [{ role: 'source', alias: 'Source', platformId: null }])
  assert.deepEqual(shared.aliases, ['Source'])
  const [original, scoped] = remap([shared, copy], imported, 'copy', 'pc')
  assert.deepEqual(original.aliases, ['Source'])
  assert.equal(scoped.rules[0].platformId, 'pc')
  assert.throws(() => remap([shared, copy], imported, '', 'pc'), /every platform/)
  assert.deepEqual(remap([original, scoped], { ...imported, entryId: 'copy' }, '', 'pc')[1].rules, [])
  assert.throws(() => remap([shared, copy], { ...imported, label: 'Original Store' }, 'copy', null))
  assert.equal(stableId(' An Example (Store) '), 'an-example-store')
  assert.deepEqual(list('  one\n\ntwo\none'), ['one', 'two'])
})
