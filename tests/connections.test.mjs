import test from 'node:test'
import assert from 'node:assert/strict'
import { validId, connections } from '../src/lib/connections.ts'

test('account IDs preserve precision and match the provider formats', () => {
  assert.equal(validId('steam', '76561198000000001'), true)
  assert.equal(validId('steam', '7656119800000000'), false)
  assert.equal(validId('discord', '18446744073709551615'), true)
  for (const value of ['@member', '12345.60', '0', '01234', '18446744073709551616'])
    assert.equal(validId('discord', value), false)
})

test('member writes never target another profile and approval pins the reviewed group', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/session') return Response.json({ csrfToken: 'csrf' })
    requests.push([url, JSON.parse(options.body)])
    return new Response(null, { status: 204 })
  })
  const provider = 'discord'
  const accountId = '12345'
  await connections.change('session', 4, 'request', provider, accountId)
  await connections.change('session', 5, 'cancel', provider, accountId)
  await connections.change('session', 8, 'disconnect', provider, accountId)
  const group = ['steam:76561198000000001', 'discord:12345']
  const member = { memberId: 'reviewed', login: 'reviewed-login', revision: 8 }
  const link = { provider, accountId, group, username: 'linked-user' }
  await connections.review('admin', member, link, 'approve')
  await connections.review('admin', member, link, 'reject')
  await connections.review('admin', member, link, 'revoke')
  assert.deepEqual(requests, [
    ['/api/profile/connections', { sessionId: 'session', revision: 4, action: 'request', provider, accountId, confirmed: false }],
    ['/api/profile/connections', { sessionId: 'session', revision: 5, action: 'cancel', provider, accountId, confirmed: false }],
    ['/api/profile/connections', { sessionId: 'session', revision: 8, action: 'disconnect', provider, accountId, confirmed: true }],
    ['/api/profile/connections/review', {
      sessionId: 'admin', memberId: 'reviewed', revision: 8, action: 'approve', provider,
      accountId, confirmed: true, group,
    }],
    ['/api/profile/connections/review', {
      sessionId: 'admin', memberId: 'reviewed', revision: 8, action: 'reject', provider, accountId, confirmed: true,
    }],
    ['/api/profile/connections/review', {
      sessionId: 'admin', memberId: 'reviewed', revision: 8, action: 'revoke', provider, accountId, confirmed: true,
    }],
  ])
})
