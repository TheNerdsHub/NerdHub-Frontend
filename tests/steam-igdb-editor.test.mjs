import assert from 'node:assert/strict'
import { test } from 'node:test'
import { api } from '../src/lib/api.ts'
import { previewLink, steamCandidates, steamReviewChanged } from '../src/lib/game-editor.ts'

const steam = {
  rootId: '671ad0000000000000000001',
  edition: { id: '671ad0000000000000000002', appid: 201, editRevision: 3 },
  steamIgdbCandidates: [971, 971, 972, 0, -1, 1.5, '973', null],
}
const exact = { id: 971, steamAppId: 201, steamEvidence: 'exact', previewToken: 'ticket' }

test('only unlinked Steam editions offer unique candidate IDs from the review queue', () => {
  assert.deepEqual(steamCandidates(steam), [971, 972])
  assert.deepEqual(steamCandidates({ ...steam, steamIgdbCandidates: null }), [])
  assert.deepEqual(steamCandidates({ ...steam, edition: { ...steam.edition, igdbId: 971 } }), [])
  assert.deepEqual(steamCandidates({ ...steam, edition: { ...steam.edition, appid: null } }), [])
})

test('resumed match jobs refresh only new information for the same unlinked Steam edition', () => {
  const editor = { ...steam, steamIgdbStatus: 'ambiguous' }
  const row = { gameId: steam.edition.id, name: 'PEAK', appId: 201, status: 'linked', igdbIds: [971] }
  const result = changes => ({ linked: 1, changes: [{ ...row, ...changes }] })
  assert.equal(steamReviewChanged(editor, result()), true)
  assert.equal(steamReviewChanged(editor, result({ status: 'ambiguous', igdbIds: [971, 973] })), true)
  assert.equal(steamReviewChanged(editor, result({ status: 'ambiguous', igdbIds: [971, 972] })), false)
  assert.equal(steamReviewChanged(editor, result({ gameId: steam.rootId })), false)
  assert.equal(steamReviewChanged(editor, result({ appId: 202 })), false)
  assert.equal(steamReviewChanged(editor, result({ status: 'failed' })), false)
  assert.equal(steamReviewChanged(editor, null), false)
  assert.equal(steamReviewChanged({ ...editor, edition: { ...editor.edition, igdbId: 971 } }, result()), false)
})

test('previewing a merged Steam edition binds the request to its own record and current root', async t => {
  const call = t.mock.method(api, 'post', async () => exact)
  assert.deepEqual(await previewLink(steam, 971), exact)
  assert.equal(call.mock.callCount(), 1)
  assert.deepEqual(call.mock.calls[0].arguments, [
    '/api/Games/metadata/by-id/' + steam.edition.id + '/igdb-preview',
    { igdbId: 971, expectedRevision: 3, expectedRootId: steam.rootId },
  ])
})

test('a correction can warn about an unverified product or duplicate without losing the existing ID', async t => {
  const expected = { ...exact, steamEvidence: 'unverified', previousId: 970, duplicateGameId: steam.rootId }
  t.mock.method(api, 'post', async () => expected)
  const correction = { ...steam, edition: { ...steam.edition, igdbId: 970 } }
  assert.deepEqual(await previewLink(correction, 971), expected)
  assert.equal(correction.edition.igdbId, 970)
})

test('never present a different app, outdated match or incomplete Steam review for confirmation', async t => {
  let response
  t.mock.method(api, 'post', async () => response)
  for (const changes of [
    { id: 972 }, { steamAppId: null }, { steamAppId: 202 }, { previousId: 970 },
    { previewToken: '' }, { steamEvidence: null }, { steamEvidence: 'conflict' },
  ]) {
    response = { ...exact, ...changes }
    await assert.rejects(previewLink(steam, 971), /no longer matches/)
  }
})

test('non-Steam editions keep their reviewed full metadata previews', async t => {
  const manual = { rootId: steam.rootId, edition: { id: steam.rootId, appid: null, editRevision: 3 } }
  const provider = { id: 971, previousId: null, previewToken: 'ticket', header: { imageId: 'banner' } }
  const post = t.mock.method(api, 'post', async () => provider)
  assert.deepEqual(await previewLink(manual, 971), provider)
  post.mock.mockImplementation(async () => exact)
  await assert.rejects(previewLink(manual, 971), /no longer matches/)
})
