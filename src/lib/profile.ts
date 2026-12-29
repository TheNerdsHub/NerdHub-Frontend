import { api } from './api.ts'
import type { PlatformEntry } from './platforms.ts'

type SteamAccount = { steamId: string; username: string }
export type Profile = {
  displayName: string
  revision: number
  accounts?: SteamAccount & { discordId?: string | null; steamAccounts?: SteamAccount[] | null }
  platforms: Partial<Record<string, { username?: string | null; url?: string | null }>>
}

export function draft(profile: Profile, fields: PlatformEntry[], platformRevision: number) {
  return {
    displayName: profile.displayName,
    platformRevision,
    platforms: fields.map(({ id: key, profileLabel, name, hint }) => ({
      key, label: profileLabel || name, hint,
      username: profile.platforms[key]?.username ?? '', url: profile.platforms[key]?.url ?? '',
    })),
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
  save: (revision: number, form: ReturnType<typeof draft>) => api.put<Profile>('/api/profile', {
    revision, platformRevision: form.platformRevision, displayName: form.displayName.trim(),
    platforms: Object.fromEntries(form.platforms.map(({ key, username, url }) =>
      [key, { username: username.trim() || null, url: url.trim() || null }])),
  }),
}
