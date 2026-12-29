import assert from 'node:assert/strict'
import test from 'node:test'
import { quoteService } from '../src/lib/quote-service.ts'

test('bulk preview uses only selected IDs and confirmation uses only the server preview token', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/session') return Response.json({ csrfToken: 'csrf' })
    assert.ok(new Headers(options.headers).get('X-CSRF-TOKEN'))
    requests.push([options.method, url, JSON.parse(options.body)])
    return Response.json({})
  })
  const path = '/api/Quotes/selection/speakers'
  const ids = ['0123456789abcdef01234567', '0123456789abcdef01234568']
  await quoteService.selectedSpeakers(ids, true)
  await quoteService.previewReplacement('selection', 'Me', 'Bailey', false)
  await quoteService.replacementPage('preview', 2)
  await quoteService.replaceSelectedSpeaker('preview')
  assert.deepEqual(requests, [
    ['POST', path, { ids, archived: true }],
    ['POST', path + '/preview', { selection: 'selection', source: 'Me', target: 'Bailey', updateDialogue: false }],
    ['POST', path + '/page', { token: 'preview', page: 2 }],
    ['PATCH', path, { token: 'preview' }],
  ])
})
