import test from 'node:test'
import assert from 'node:assert/strict'
import {
  accountLabel, accountOption, assignmentLimit, createProfileLabeler, linkChoices, mappingForRow, matchesAccount,
  profileAssignments, reconfirmsDiscord, suggestedAssignments,
} from '../src/lib/profile-assignments.ts'

const main = '76561198000000001'
const alt = '76561198000000002'
const discord = '18446744073709551615'
const member = { memberId: 'member', login: 'orbit', name: 'Orbit Fox', isSelf: true, revision: 7, links: [] }
const mapping = {
  username: 'Primary', nickname: 'Captain', group: [`steam:${main}`, `steam:${alt}`, `discord:${discord}`],
  steamAccounts: [{ steamId: main, username: 'Primary' }, { steamId: alt, username: 'Backup' }],
  ownerId: null, ownerLogin: null, linked: [], suggestedMemberId: member.memberId,
}
const chat = {
  ...mapping, username: 'Chat', nickname: null, group: ['discord:1'], steamAccounts: [],
}
const steamLink = { provider: 'steam', accountId: alt, verifiedAt: '2026-12-01', needsReview: false }
const discordLink = { provider: 'discord', accountId: discord, verifiedAt: '2026-12-01', needsReview: false }

test('an alternate, primary or Discord action selects the whole current group by exact ID', () => {
  for (const row of [{ steamId: main }, { steamId: alt }, { discordId: discord }])
    assert.equal(mappingForRow([chat, mapping], row), mapping)
  assert.equal(mappingForRow([mapping, chat], { discordId: '1' }), chat)
  assert.equal(mappingForRow([mapping], { steamId: '76561198000000003', username: 'Primary' }), undefined)
  for (const query of [main, alt, discord, 'capTAin ', 'pri', 'BACKUP']) assert.ok(matchesAccount(mapping, query))
  assert.ok(!matchesAccount(chat, 'backup'))
  assert.equal(accountLabel(mapping), 'Captain (Primary)')
  assert.match(accountOption(mapping), /Alt · Backup/)
  assert.equal(accountLabel(chat), 'Chat')
  assert.equal(createProfileLabeler([member])(member), 'Orbit Fox (orbit) (you)')
})

test('Steam nicknames and usernames are searchable and both appear when distinct', () => {
  const named = { ...mapping, steamAccounts: [
    { steamId: main, username: 'Primary', nickname: 'Captain' },
    { steamId: alt, username: 'Backup', nickname: 'Sidekick' },
  ] }
  for (const query of [' CAPtain ', 'Primary', 'SiDeKiCk', 'backup', alt]) assert.ok(matchesAccount(named, query))
  assert.equal(accountOption(named), 'Captain (Primary) · Steam …00001 · Alt · Sidekick (Backup)')
  assert.equal(accountLabel(named.steamAccounts[1]), 'Sidekick (Backup)')
  for (const nickname of [undefined, null, '', 'Backup'])
    assert.equal(accountLabel({ username: 'Backup', nickname }), 'Backup')
})

test('duplicate sign-ins stay identifiable in the picker, review and compact action labels', () => {
  const one = { ...member, memberId: 'aaaaaaaaaaaa0000' }
  const two = { ...member, memberId: 'bbbbbbbbbbbb1111', isSelf: false }
  const unique = { ...member, memberId: 'cccccccccccc2222', login: 'other', isSelf: false }
  const label = createProfileLabeler([one, two, unique])
  assert.equal(label(one), 'Orbit Fox (orbit) (you) · aaaaaaaaaaaa')
  assert.equal(label(two), 'Orbit Fox (orbit) · bbbbbbbbbbbb')
  assert.equal(label(two, true), 'orbit · bbbbbbbbbbbb')
  assert.equal(label(unique), 'Orbit Fox (other)')
  assert.equal(label(unique, true), 'other')
  assert.match(createProfileLabeler([one, { ...two, login: 'ORBIT' }])(one), /aaaaaaaaaaaa/)
})

test('only a changed Discord verification needs a reminder to opt into DMs again', () => {
  const stale = { ...member, links: [{ ...discordLink, needsReview: true }] }
  assert.ok(reconfirmsDiscord(stale, ['steam', 'discord']))
  assert.ok(!reconfirmsDiscord(stale, ['steam']))
  assert.ok(!reconfirmsDiscord({ ...member, links: [discordLink] }, ['discord']))
  assert.ok(!reconfirmsDiscord({ ...member, links: [{ ...steamLink, needsReview: true }] }, ['steam', 'discord']))
  assert.ok(!reconfirmsDiscord(member, ['discord']))
})

test('partial owners may add the second provider, never transfer or silently replace it', () => {
  const owned = { ...mapping, ownerId: member.memberId, linked: ['steam'] }
  const profile = { ...member, links: [steamLink] }
  assert.deepEqual(linkChoices(owned, profile).available, ['discord'])
  assert.match(linkChoices(owned, { ...member, memberId: 'different' }).blocked, /another profile/)
  assert.match(linkChoices({ ...owned, linked: ['steam', 'discord'] }, profile).blocked, /already linked/)
  assert.deepEqual(linkChoices(chat, profile).available, ['discord'])
  assert.match(linkChoices(chat, profile, [owned, chat]).blocked, /already has an account group/)
  assert.deepEqual(linkChoices(chat, profile, [{ ...owned, group: owned.group.slice(0, 2) }, chat]).available, ['discord'])
  const pending = { ...steamLink, verifiedAt: null }
  assert.deepEqual(linkChoices(mapping, { ...member, links: [pending] }).available, ['steam', 'discord'])
  assert.match(linkChoices(mapping, { ...member, links: [{ ...pending, accountId: 'other' }] }).blocked, /request/)
  assert.match(linkChoices(chat, { ...member, links: [discordLink] }).blocked, /different Discord link/)
})

test('all affected providers must be reconfirmed and split accounts need review', () => {
  const profile = { ...member, links: [steamLink, discordLink].map(link => ({ ...link, needsReview: true })) }
  const updated = { ...mapping, ownerId: member.memberId }
  assert.deepEqual(linkChoices(updated, profile).required, ['steam', 'discord'])
  assert.match(linkChoices({ ...updated, group: [`steam:${main}`, `discord:${discord}`] }, profile).blocked, /Review Profile Links/)
  assert.deepEqual(suggestedAssignments({ members: [profile], mappings: [updated] }), [])
})

test('only unambiguous, current, unclaimed suggestions reach the review screen', () => {
  const directory = { members: [member], mappings: [mapping] }
  assert.deepEqual(suggestedAssignments(directory), [{ member, mapping, providers: ['steam', 'discord'] }])
  assert.deepEqual(suggestedAssignments({ ...directory, members: [] }), [])
  assert.deepEqual(suggestedAssignments({ ...directory, mappings: [mapping, chat] }), [])
  assert.deepEqual(suggestedAssignments({ ...directory, mappings: [{ ...mapping, ownerId: member.memberId }] }), [])
  assert.deepEqual(suggestedAssignments({ ...directory, mappings: [{ ...mapping, suggestedMemberId: null }] }), [])
  const members = Array.from({ length: 150 }, (_, i) => ({ ...member, memberId: String(i) }))
  const mappings = members.map(item => ({ ...chat, suggestedMemberId: item.memberId, group: ['discord:' + item.memberId] }))
  assert.equal(suggestedAssignments({ members, mappings }).length, assignmentLimit)
})

test('linking sends only the approved IDs, revisions, providers, source and sign-in details', async t => {
  const other = { ...member, memberId: 'other', login: 'friendly', revision: 0 }
  const directory = { source: 'authentik', warning: null, members: [member, other], mappings: [mapping, chat] }
  const result = { assigned: ['member'], conflicts: ['other'] }
  const controller = new AbortController()
  const writes = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/session') return Response.json({ csrfToken: 'session-csrf' })
    if (url === '/api/profile/connections/directory') {
      assert.equal(options.signal, controller.signal)
      return Response.json(directory)
    }
    assert.equal(url, '/api/profile/connections/assign')
    assert.equal(options.method, 'POST')
    assert.ok(options.headers.get('X-CSRF-TOKEN'))
    writes.push(JSON.parse(options.body))
    return Response.json(result)
  })
  assert.deepEqual(await profileAssignments.directory(controller.signal), directory)
  assert.deepEqual(writes, [])
  assert.deepEqual(await profileAssignments.save('session', 'authentik', [
    { mapping, member, providers: ['steam'] }, { mapping: chat, member: other, providers: ['discord'] },
  ]), result)
  assert.deepEqual(writes, [{
    source: 'authentik', sessionId: 'session', confirmed: true, assignments: [
      { memberId: 'member', login: 'orbit', revision: 7, username: 'Primary', group: mapping.group, providers: ['steam'] },
      { memberId: 'other', login: 'friendly', revision: 0, username: 'Chat', group: chat.group, providers: ['discord'] },
    ],
  }])
})
