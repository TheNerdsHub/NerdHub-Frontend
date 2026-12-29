import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aliases, availabilityIcon, availabilityLabel, cardLabel, choices, findPlatform, spelling, steamStore } from '../src/lib/platforms.ts'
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

test('availability labels use the active platform family and only configured local icons', () => {
  const shop = { ...library, store: true, group: 'First-Party Console' }
  const entries = [
    { ...entry, icon: 'pc' },
    { ...shop, retired: true, icon: 'mobile', availabilityGroup: 'Xbox' },
    { ...shop, availabilityGroup: 'Xbox', icon: 'xbox' },
  ]
  assert.equal(availabilityLabel(shop), '')
  assert.equal(availabilityLabel(entry), 'PC')
  assert.equal(availabilityLabel({ ...entry, platform: false, cardLabel: null }), 'Windows')
  assert.equal(availabilityLabel({ ...entry, availabilityGroup: 'Desktop' }), 'Desktop')
  assert.equal(availabilityIcon(entries, 'First-Party Console'), null)
  assert.equal(availabilityIcon(entries, 'pc'), 'pc')
  assert.equal(availabilityIcon(entries, 'XBOX'), 'xbox')
  assert.equal(availabilityIcon(entries, 'X-box'), null)
  for (const icon of ['unknown', 'constructor', 'https://example.org/icon', null, undefined])
    assert.equal(availabilityIcon([{ ...entry, icon }], 'PC'), null)
})

test('a shared icon changes together while manual storefront groups and retired entries stay untouched', async () => {
  const { availabilityPeers, withEntry } = await import('../src/lib/platform-admin.ts')
  const shop = { ...library, store: true, group: 'First-Party PC', availabilityGroup: 'pc', icon: 'pc' }
  const retired = { ...shop, id: 'retired', retired: true, icon: 'gamepad' }
  const entries = [entry, shop, retired, social]
  const draft = { ...entry, icon: 'windows' }
  assert.deepEqual(availabilityPeers(entries, draft), [shop])
  assert.deepEqual(availabilityPeers(entries, { ...draft, retired: true }), [])
  assert.deepEqual(availabilityPeers(entries, { ...draft, availabilityGroup: 'Retro PC' }), [])
  assert.deepEqual(availabilityPeers(entries, social), [])
  const updated = withEntry(entries, draft)
  assert.deepEqual(updated, [{ ...shop, icon: 'windows' }, retired, social, draft])
  assert.equal(availabilityIcon(updated, 'PC'), 'windows')
  assert.equal(availabilityIcon(withEntry(updated, { ...draft, icon: null }), 'PC'), null)
  assert.equal(shop.icon, 'pc')
})

test('moving a single platform leaves its family intact unless a group move is requested', async () => {
  const { withEntry } = await import('../src/lib/platform-admin.ts')
  const steam = { ...library, id: 'steam', name: 'Steam', store: true, group: 'PC stores', availabilityGroup: 'PC', icon: 'pc' }
  const retired = { ...steam, id: 'old', retired: true }
  const other = { ...library, availabilityGroup: 'Desktop', icon: 'gamepad' }
  const entries = [entry, steam, retired, other]
  const target = { ...entry, availabilityGroup: 'Desktop', icon: 'windows' }
  assert.deepEqual(withEntry(entries, target), [steam, retired, { ...other, icon: 'windows' }, target])
  assert.deepEqual(withEntry(entries, target, true), [
    { ...steam, icon: 'windows', availabilityGroup: 'Desktop' }, retired, { ...other, icon: 'windows' }, target,
  ])
  assert.deepEqual(withEntry(entries, { ...target, retired: true }, true), [steam, retired, other, { ...target, retired: true }])
  assert.equal(withEntry(entries, { ...target, availabilityGroup: null }, true)[0].availabilityGroup, 'PC')
})

test('party editions distinguish the platform from the library shown in the admin review', () => {
  const edition = { name: 'Imported', platformName: 'PC (Windows)', librarySource: 'Xbox app' }
  assert.equal(editionLabel(edition, [entry, library]), 'Imported · PC')
  assert.equal(editionLabel(edition, [entry, library], true), 'Imported · PC · From Xbox')
  assert.equal(editionLabel({ ...edition, appid: 42 }, [{ id: 'steam', name: 'Renamed' }]), 'Imported · Renamed 42')
})

test('native store links bind to the provider ID and use editable labels', () => {
  const platform = { ...library, id: 'steam', name: 'Steam renamed', store: true, group: 'Desktop' }
  for (const invalid of [0, -1, NaN, 5.5]) assert.equal(steamStore([], invalid), undefined)
  assert.deepEqual(steamStore([], 550), {
    storeId: 'steam', name: 'Steam', group: '', priority: 0, url: 'https://store.steampowered.com/app/550',
  })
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
