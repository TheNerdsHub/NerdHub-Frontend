import { api, type PageResult } from './api.ts'

export interface GameDetails {
  id?: string
  appid: number | null
  name: string
  shortDescription?: string
  headerImage?: string
  platformName?: string
  librarySource?: string
  manualOwners?: { name: string; playtimeMinutes: number | null }[]
  manualOwnerNames?: string[]
  capsuleImage?: string
  priceOverview?: {
    currency: string
    initial: number
    final: number
    discountPercent: number
    initialFormatted?: string
    finalFormatted?: string
  }
  priceObservation?: { status: string; country: string | null; checkedAt: string } | null
  isFree?: boolean
  platforms?: { windows: boolean; mac: boolean; linux: boolean }
  genres?: { description: string }[]
  developers?: string[]
  publishers?: string[]
  metacritic?: { score: number }
  releaseDate?: { date: string; comingSoon: boolean }
  categories?: { description: string }[]
  detailedDescription?: string
  aboutTheGame?: string
  controllerSupport?: string
  pcRequirements?: { minimum?: string; recommended?: string }
  macRequirements?: { minimum?: string; recommended?: string }
  linuxRequirements?: { minimum?: string; recommended?: string }
  ownedBy?: { steamId: string[] }
  playtimeByUser?: Record<string, {
    playtime_forever: number
    rtime_last_played: number
    playtime_windows_forever?: number
    playtime_mac_forever?: number
    playtime_linux_forever?: number
    playtime_deck_forever?: number
    playtime_disconnected?: number
  }>
  totalPlaytimeFormatted?: string
  lastPlayedDateFormatted?: string
  lastModifiedTime?: string
}

export interface UserMapping {
  steamId: string
  username: string
  nickname?: string
  discordId?: string
}

export interface PlayniteImportResult {
  imported: number
  skipped: number
  reviewCount: number
  potentialDuplicates: {
    row: number
    name: string
    source: string
    platform: string | null
    matches: {
      name: string
      source: string | null
      platform: string | null
      appId: number | null
      id: string | null
    }[]
  }[]
}

export function gameHref(game: GameDetails) {
  const key = game.appid || game.id
  return key ? `/games/${key}` : null
}

export const gameService = {
  getUserMappings: () => api.get<UserMapping[]>('/api/Games/get-all-usernames'),

  addOrUpdateUserMapping: (mapping: UserMapping) =>
    api.post<{ message: string }>('/api/Games/add-or-update-user-mapping', mapping),

  createManualGame: (form: FormData) => api.post<GameDetails>('/api/Games/manual', form),

  importPlaynite: (form: FormData) =>
    api.post<PlayniteImportResult>('/api/Games/playnite', form),

  startUpdate: (steamIds: string, overrideExisting = false, appIds?: number[]) =>
    api.post<{ operationId: string }>('/api/update-jobs', {
      kind: 'libraries', steamIds: steamIds.split(',').map(id => id.trim()).filter(Boolean), overrideExisting, appIds,
    }),

  startPriceUpdate: (batchSize = 400) =>
    api.post<{ operationId: string }>('/api/update-jobs', { kind: 'prices', batchSize }),

  startGameInfoUpdate: (appId?: number) =>
    api.post<{ operationId: string }>('/api/update-jobs', { kind: 'metadata', appIds: appId ? [appId] : [] }),

  async searchCatalog(search: string, page: number) {
    const result = await api.get<PageResult<GameDetails>>(`/api/catalog?${new URLSearchParams({
      search, page: String(page), hideNoPrice: 'false', sort: 'name', descending: 'false', includeTotal: 'false',
    })}`)
    // Catalog search falls back to partial matches for missing IDs. Never offer those for deletion.
    if (/^\d+$/.test(search)) {
      const items = result.items.filter(game => game.appid === Number(search))
      return { items, total: items.length, hasMore: false }
    }
    return result
  },
  deleteGame: (id: number) => api.delete(`/api/Games/${id}`),
  deleteManualGame: (id: string) => api.delete(`/api/Games/by-id/${id}`),

  getBlacklist: (signal?: AbortSignal) => api.get<number[]>("/api/Games/blacklist", signal),
  addToBlacklist: (id: number) => api.post<{ added: number; alreadyListed: number }>('/api/Games/blacklist', id),
  removeFromBlacklist: (id: number) => api.delete(`/api/Games/blacklist/${id}`),

  blacklistUpdateFailures: (operationId: string, appIds: number[]) =>
    api.post<{ added: number; alreadyListed: number }>(
      `/api/update-jobs/${encodeURIComponent(operationId)}/blacklist`, appIds),

  getProgress: (operationId: string, signal?: AbortSignal) =>
    api.get<{
      progress: number
      phase: string
      message: string
      retryAfterSeconds?: number
      result?: Record<string, unknown> | null
    }>(`/api/update-jobs/${operationId}`, signal),
}
