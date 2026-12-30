import { api } from './api.ts'
import type { PlatformEntry } from './platforms.ts'
import type { ConnectionStatus, LinkedAccounts } from './connections.ts'

type Handle = { username?: string | null; url?: string | null }
export type MemberSearch = {
  members: { displayName: string; platforms: Partial<Record<string, Handle>> }[]
  hasMore: boolean
}
export type Profile = {
  displayName: string
  revision: number
  accounts?: LinkedAccounts
  connections?: ConnectionStatus
  platforms: Partial<Record<string, Handle & { shared?: boolean }>>
}

const handleOnly = new Set(['epic', 'ubisoft', 'battlenet', 'riot', 'playstation', 'nintendo', 'meta', 'plex'])

export function draft(profile: Profile, fields: PlatformEntry[], platformRevision: number) {
  return {
    displayName: profile.displayName,
    platformRevision,
    makeAllPrivate: false,
    platforms: fields.map(({ id: key, profileLabel, name, hint, icon }) => ({
      key, label: profileLabel || name, hint, icon,
      // Keep an existing link editable until the member saves its removal.
      showUrl: !handleOnly.has(key) || !!profile.platforms[key]?.url,
      username: profile.platforms[key]?.username ?? '', url: profile.platforms[key]?.url ?? '',
      shared: profile.platforms[key]?.shared ?? false,
    })),
  }
}

export async function copyHandle(handle: string, label: string) {
  try {
    await navigator.clipboard.writeText(handle)
    return label + ' handle copied.'
  } catch {
    return 'Copy failed. Select the handle and copy it manually.'
  }
}

export function linkError(value: string) {
  if (!value.trim()) return ''
  try {
    const url = new URL(value.trim())
    if (/^https?:\/\//i.test(value.trim()) && !url.username && !url.password && !/\s/.test(value.trim())) return ''
  } catch { /* Give the same guidance for incomplete URLs. */ }
  return 'Enter a full http or https URL without spaces or embedded credentials.'
}

export const profiles = {
  get: (signal: AbortSignal) => api.get<Profile>('/api/profile', signal),
  members: (name: string, page: number, signal: AbortSignal) =>
    api.get<MemberSearch>('/api/profile/members?' + new URLSearchParams({ name, page: String(page) }), signal),
  save: (revision: number, form: ReturnType<typeof draft>) => api.put<Profile>('/api/profile', {
    revision, platformRevision: form.platformRevision, displayName: form.displayName.trim(),
    // An explicit opt-in after Make All Private must not restore hidden shares.
    ...(form.makeAllPrivate && form.platforms.some(item => item.shared)
      ? { clearHiddenShares: true } : { makeAllPrivate: form.makeAllPrivate }),
    platforms: Object.fromEntries(form.platforms.map(({ key, username, url, shared }) =>
      [key, { username: username.trim() || null, url: url.trim() || null, shared }])),
  }),
}
