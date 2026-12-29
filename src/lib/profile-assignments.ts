import { api } from './api.ts'
import { providerName, providers, type LinkedSteamAccount, type PersonalLink, type Provider } from './connections.ts'
import type { AccountMapping } from './game-service.ts'

export interface SignInProfile {
  memberId: string
  login: string
  name: string | null
  isSelf: boolean
  revision: number
  links: PersonalLink[]
}

export interface ProfileMapping {
  username: string
  nickname: string | null
  group: string[]
  steamAccounts: LinkedSteamAccount[]
  ownerId: string | null
  ownerLogin: string | null
  linked: Provider[]
  suggestedMemberId: string | null
}

export interface ProfileDirectory {
  source: 'authentik' | 'signins'
  warning: string | null
  members: SignInProfile[]
  mappings: ProfileMapping[]
}

export interface Assignment {
  mapping: ProfileMapping
  member: SignInProfile
  providers: Provider[]
}

export const assignmentLimit = 100

// A row can be an alternate Steam account. Select its whole family by ID, never by nickname.
export function mappingForRow(mappings: ProfileMapping[], row: AccountMapping) {
  const key = row.steamId ? 'steam:' + row.steamId : 'discord:' + row.discordId
  return mappings.find(item => item.group.includes(key))
}

export function matchesAccount(mapping: ProfileMapping, search: string) {
  const query = search.trim().toLowerCase()
  const matches = (value?: string | null) => value?.toLowerCase().includes(query)
  return !query || matches(mapping.username) || matches(mapping.nickname) || mapping.group.some(matches) ||
    mapping.steamAccounts.some(item => matches(item.username) || matches(item.nickname))
}

// Use the complete directory so a search or a staged pair never hides a name collision.
export function createProfileLabeler(members: SignInProfile[]) {
  const counts = new Map<string, number>()
  for (const member of members) {
    const login = member.login.trim().toLowerCase()
    counts.set(login, (counts.get(login) ?? 0) + 1)
  }
  return (member: SignInProfile, compact = false) => {
    const { login, name, isSelf, memberId } = member
    const duplicate = (counts.get(login.trim().toLowerCase()) ?? 0) > 1
    const label = !compact && name && name !== login ? `${name} (${login})` : login
    return label + (!compact && isSelf ? ' (you)' : '') + (duplicate ? ' · ' + memberId.slice(0, 12) : '')
  }
}

export function accountLabel({ nickname, username }: { nickname?: string | null; username: string }) {
  return nickname && nickname !== username ? `${nickname} (${username})` : username
}

export function accountOption(mapping: ProfileMapping) {
  const [provider, id] = mapping.group[0].split(':')
  const label = provider === 'steam' ? 'Steam' : 'Discord'
  const alts = mapping.steamAccounts.slice(1).map(accountLabel)
  const suffix = alts.length ? ` · ${alts.length === 1 ? 'Alt' : 'Alts'} · ${alts.join(', ')}` : ''
  return `${accountLabel(mapping)} · ${label} ${id.length > 5 ? '…' + id.slice(-5) : id}${suffix}`
}

export function reconfirmsDiscord(member: SignInProfile, selected: Provider[]) {
  return selected.includes('discord') && member.links.some(link => link.provider === 'discord' && link.needsReview)
}

export function linkChoices(mapping: ProfileMapping, member: SignInProfile, mappings: ProfileMapping[] = []) {
  const blocked = (reason: string) => ({ blocked: reason, available: [], required: [] })
  if (mapping.ownerId && mapping.ownerId !== member.memberId)
    return blocked('This group belongs to another profile. Check Review Profile Links before changing the owner.')
  const has = (provider: Provider) => mapping.group.some(key => key.startsWith(provider + ':'))
  const required: Provider[] = []
  for (const link of member.links) {
    const key = link.provider + ':' + link.accountId
    if (!has(link.provider) && !link.needsReview) {
      // A standalone Steam group and a standalone Discord group can coexist.
      // A current link to a mixed group already reserves both providers.
      const current = link.verifiedAt && mappings.find(item => item.group.includes(key))
      if (current && providers.some(provider => has(provider) && current.group.some(id => id.startsWith(provider + ':'))))
        return blocked('This profile already has an account group that includes this service. Check Review Profile Links first.')
      continue
    }
    if (!mapping.group.includes(key)) {
      const status = link.verifiedAt ? 'link' : 'request'
      return blocked(`This profile has a different ${providerName(link.provider)} ${status}. Check Review Profile Links first.`)
    }
    if (link.needsReview) required.push(link.provider)
  }
  const available = providers.filter(provider => has(provider) && !mapping.linked.includes(provider))
  return available.length ? { available, required, blocked: '' } : blocked('This account is already linked.')
}

// These are only candidates for the review screen. Never pick between competing name matches.
export function suggestedAssignments(directory: ProfileDirectory): Assignment[] {
  const members = new Map(directory.members.map(item => [item.memberId, item]))
  const unique = new Map<string, Assignment | null>()
  for (const mapping of directory.mappings) {
    const id = mapping.suggestedMemberId
    if (!id || mapping.ownerId) continue
    const member = members.get(id)
    if (!member) continue
    const choices = linkChoices(mapping, member, directory.mappings)
    if (choices.blocked || choices.required.length) continue
    unique.set(id, unique.has(id) ? null : { member, mapping, providers: choices.available })
  }
  return [...unique.values()].filter((pair): pair is Assignment => pair !== null).slice(0, assignmentLimit)
}

const base = '/api/profile/connections'
export const profileAssignments = {
  directory: (signal: AbortSignal) => api.get<ProfileDirectory>(base + '/directory', signal),
  save: (sessionId: string, source: ProfileDirectory['source'], pairs: Assignment[]) =>
    api.post<{ assigned: string[]; conflicts: string[] }>(base + '/assign', {
      sessionId, source, confirmed: true,
      assignments: pairs.map(({ member, mapping, providers }) => ({
        memberId: member.memberId, login: member.login, revision: member.revision,
        username: mapping.username, group: mapping.group, providers,
      })),
    }),
}
