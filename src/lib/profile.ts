import { api } from './api.ts'

export const platforms = {
  steam: 'Steam', discord: 'Discord', xbox: 'Xbox', gog: 'GOG', playstation: 'PlayStation', plex: 'Plex',
} as const

type Platform = keyof typeof platforms
type SteamAccount = { steamId: string; username: string }
export const platformKeys = Object.keys(platforms) as Platform[]
export type Profile = {
  displayName: string
  revision: number
  accounts?: SteamAccount & { discordId?: string | null; steamAccounts?: SteamAccount[] | null }
  platforms: Partial<Record<Platform, { username?: string | null; url?: string | null }>>
}

export function draft(profile: Profile) {
  return {
    displayName: profile.displayName,
    platforms: platformKeys.map(key => ({
      key, username: profile.platforms[key]?.username ?? '', url: profile.platforms[key]?.url ?? '',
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
    revision, displayName: form.displayName.trim(),
    platforms: Object.fromEntries(form.platforms.map(({ key, username, url }) =>
      [key, { username: username.trim() || null, url: url.trim() || null }])),
  }),
}
