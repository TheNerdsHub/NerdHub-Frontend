import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gameLinks, metadataEdits, selectedSystems } from '../src/lib/game-editor.ts'

const game = {
  name: 'Old title',
  releaseDate: { date: 'Dec 25, 2021', comingSoon: false },
  genres: [{ description: 'Mystery', genreId: '7' }],
  developers: ['The studio'],
  platforms: { mac: false, linux: true, amiga: true },
  pcRequirements: { minimum: '2 GB\r\nLite edition' },
  storefronts: [{ name: 'GOG', url: 'https://www.gog.com/game/demo' }, { name: 'GOG', productId: 'without-link' }],
}

test('saving a title preserves hidden fields, provider tag IDs, legacy dates and unidentified store products', () => {
  const form = new FormData()
  form.set('name', ' New title ')
  form.set('releaseDate', 'Dec 25, 2021')
  form.set('genres', 'Mystery')
  form.set('pcRequirements-minimum', '2 GB\nLite edition')
  assert.deepEqual(metadataEdits(form, game, [], ['linux', 'amiga'], gameLinks(game)), { name: 'New title' })
})

test('clearing, restoring and uploading remain independent actions', () => {
  const form = new FormData()
  form.set('name', 'Ignored pending restore')
  form.set('developers', '   ')
  form.set('categories', 'Action\nAction\n Role playing\n')
  const changes = metadataEdits(form, game, ['name', 'storefronts'], selectedSystems(game), [],
    { edit: 'restore' }, { edit: { action: 'upload', upload: 'YQ==' } })
  assert.deepEqual(changes, { restoreFields: ['name', 'storefronts', 'headerImage'],
    portrait: { action: 'upload', upload: 'YQ==' }, developers: [], categories: ['Action', 'Role playing'] })
})

test('only a reviewed SteamGridDB token leaves the artwork picker', () => {
  const header = { edit: { action: 'steamgriddb', imageId: 'opaque-ticket' },
    label: 'Reviewed by Artist', url: '/api/Games/by-id/1/steamgriddb/preview?key=opaque-ticket' }
  assert.deepEqual(metadataEdits(new FormData(), game, [], selectedSystems(game), gameLinks(game), header),
    { header: header.edit })
})
