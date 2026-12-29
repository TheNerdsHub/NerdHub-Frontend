import { api } from './api.ts'

export const providers = ['steam', 'discord'] as const
export type Provider = typeof providers[number]
export const providerName = (provider: Provider) => provider === 'steam' ? 'Steam' : 'Discord'
export type LinkedAccounts = {
  steamId: string | null
  username: string
  discordId: string | null
  steamAccounts?: { steamId: string; username: string }[]
}
type Account = { provider: Provider; accountId: string }
type Link = Account & { verifiedAt: string | null; expiresAt: string | null }
export type PersonalLink = Link & { code: string | null; needsReview: boolean }
export type ConnectionStatus = {
  revision: number
  suggestedSteamId: string | null
  suggestedDiscordId: string | null
  claimMismatch: boolean
  links: PersonalLink[]
  lastActions: Partial<Record<Provider, string>>
}

export type ReviewLink = Link & {
  requestedAt: string
  group: string[]
  username: string | null
  claimMismatch: boolean
  blocked: string | null
}
export type ReviewMember = {
  memberId: string
  login: string
  revision: number
  links: ReviewLink[]
  history: (Account & { actorLogin: string; actorId: string; at: string; action: string; group: string[] | null })[]
}

export type MemberAction = 'request' | 'cancel' | 'disconnect'
export type ReviewAction = 'approve' | 'reject' | 'revoke'

export function validId(provider: Provider, value: string) {
  return provider === 'steam' ? /^\d{17}$/.test(value)
    : /^[1-9]\d{0,19}$/.test(value) && BigInt(value) <= 18446744073709551615n
}

const base = '/api/profile/connections'
export const connections = {
  change: (sessionId: string, revision: number, action: MemberAction, provider: Provider, accountId: string) =>
    api.postEmpty(base, { sessionId, revision, action, provider, accountId, confirmed: action === 'disconnect' }),
  reviews: (signal: AbortSignal) => api.get<ReviewMember[]>(base + '/review', signal),
  review: (sessionId: string, member: ReviewMember, link: ReviewLink, action: ReviewAction, code: string) =>
    api.postEmpty(base + '/review', {
      sessionId, memberId: member.memberId, revision: member.revision, action,
      provider: link.provider, accountId: link.accountId, confirmed: true,
      ...(action === 'approve' ? { code: code.trim(), group: link.group } : {}),
    }),
}
