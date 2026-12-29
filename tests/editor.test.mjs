import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gameLinks, metadataEdits, selectedSystems, storePreview } from '../src/lib/game-editor.ts'

const game = {
  name: 'Old title',
  releaseDate: { date: 'Dec 25, 2021', comingSoon: false },
  genres: [{ description: 'Mystery', genreId: '7' }],
  developers: ['The studio'],
  platforms: { mac: false, linux: true, amiga: true },
  pcRequirements: { minimum: '2 GB\r\nLite edition' },
  storefronts: [{ name: 'GOG', url: 'https://www.gog.com/game/demo' }, { name: 'GOG', productId: 'without-link' }],
}

const editor = { edition: game, manualFields: [], defaults: {}, excludedStoreIds: [] }

test('saving a title preserves hidden fields, provider tag IDs, legacy dates and unidentified store products', () => {
  const form = new FormData()
  form.set('name', ' New title ')
  form.set('releaseDate', 'Dec 25, 2021')
  form.set('genres', 'Mystery')
  form.set('pcRequirements-minimum', '2 GB\nLite edition')
  assert.deepEqual(metadataEdits(form, editor, [], ['linux', 'amiga'], gameLinks(editor)), { name: 'New title' })
})

test('clearing, restoring and uploading remain independent actions', () => {
  const form = new FormData()
  form.set('name', 'Ignored pending restore')
  form.set('developers', '   ')
  form.set('categories', 'Action\nAction\n Role playing\n')
  const changes = metadataEdits(form, editor, ['name', 'storefronts'], selectedSystems(game), gameLinks(editor),
    { edit: 'restore' }, { edit: { action: 'upload', upload: 'YQ==' } })
  assert.deepEqual(changes, { restoreFields: ['name', 'storefronts', 'headerImage'],
    portrait: { action: 'upload', upload: 'YQ==' }, developers: [], categories: ['Action', 'Role playing'] })
})

test('only a reviewed SteamGridDB token leaves the artwork picker', () => {
  const header = { edit: { action: 'steamgriddb', imageId: 'opaque-ticket' },
    label: 'Reviewed by Artist', url: '/api/Games/by-id/1/steamgriddb/preview?key=opaque-ticket' }
  assert.deepEqual(metadataEdits(new FormData(), editor, [], selectedSystems(game), gameLinks(editor), header),
    { header: header.edit })
})

const stores = [
  { id: 'gog', name: 'GOG', store: true, aliases: ['GOG.com'], rules: [] },
  { id: 'microsoft', name: 'Microsoft Store', store: true, aliases: ['Microsoft'], rules: [] },
  { id: 'nintendo', name: 'Nintendo', store: true, aliases: [], rules: [] },
]
const automatic = [
  { source: 'IGDB', storeId: 'gog', name: 'GOG', url: 'https://www.gog.com/game/demo', productId: '123' },
  { source: 'IGDB', storeId: 'microsoft', name: 'Microsoft Store', url: 'https://www.microsoft.com/demo' },
  { source: 'IGDB', storeId: 'nintendo', name: 'Nintendo', productId: '456' },
]
const manual = { name: 'GOG', url: 'https://www.gog.com/game/corrected' }
const overridden = {
  manualFields: ['storefronts'], defaults: { storefronts: automatic }, excludedStoreIds: ['microsoft'],
  edition: { ...game, storefronts: [{ ...manual, storeId: 'gog', source: 'Manual' }, automatic[2]] },
}
function editStores(source, draft, restore = []) {
  return metadataEdits(new FormData(), source, restore, selectedSystems(source.edition), storePreview(source, draft, stores))
}

test('manual edits only submit corrected links and hidden store IDs, never automatic products', () => {
  const source = { ...editor, edition: { ...game, storefronts: automatic } }
  const draft = gameLinks(source)
  assert.deepEqual(draft, { manual: [], excludedStoreIds: [] })
  draft.manual.push({ ...manual, name: ' GOG.com ' })
  draft.excludedStoreIds.push('microsoft')
  assert.deepEqual(storePreview(source, draft, stores).visible, [automatic[2]])
  assert.deepEqual(editStores(source, draft), {
    storefronts: [{ ...manual, name: 'GOG.com' }], excludedStoreIds: ['microsoft'],
  })
})

test('per-store restore and explicit exclusion preserve other links across edits', () => {
  const draft = gameLinks(overridden)
  assert.deepEqual(draft, { manual: [manual], excludedStoreIds: ['microsoft'] })
  assert.deepEqual(editStores(overridden, draft), {})
  draft.manual = []
  assert.deepEqual(storePreview(overridden, draft, stores).visible, [automatic[0], automatic[2]])
  assert.deepEqual(editStores(overridden, draft), { storefronts: [], excludedStoreIds: ['microsoft'] })
  draft.excludedStoreIds = []
  assert.deepEqual(editStores(overridden, draft), { restoreFields: ['storefronts'] })
  assert.deepEqual(storePreview(overridden, draft, stores).visible, automatic)
})

test('new links supersede a hidden store, and clearing an override restores its previous hidden state', () => {
  const draft = gameLinks(overridden)
  const xbox = { name: 'Microsoft', url: 'https://www.microsoft.com/edition' }
  draft.manual.push(xbox)
  assert.deepEqual(editStores(overridden, draft), { storefronts: [manual, xbox], excludedStoreIds: [] })
  assert.deepEqual(editStores(overridden, draft, ['storefronts']), { restoreFields: ['storefronts'] })
  draft.manual.pop()
  assert.deepEqual(editStores(overridden, draft), {})
})

test('a legacy cleared store list stays cleared on an unrelated change', () => {
  const cleared = { ...overridden, storeLinksCleared: true, excludedStoreIds: ['microsoft', 'nintendo', 'gog'],
    edition: { ...game, storefronts: [] } }
  const draft = gameLinks(cleared)
  assert.deepEqual(storePreview(cleared, draft, stores).visible, [])
  assert.deepEqual(editStores(cleared, draft), {})
  draft.excludedStoreIds.splice(1, 1)
  assert.deepEqual(editStores(cleared, draft), { storefronts: [], excludedStoreIds: ['gog', 'microsoft'] })
})

test('removing the last manual correction resumes discovery even before any default was saved', () => {
  const legacy = { ...overridden, defaults: {}, excludedStoreIds: [] }
  assert.deepEqual(editStores(legacy, { manual: [], excludedStoreIds: [] }), { restoreFields: ['storefronts'] })
})
