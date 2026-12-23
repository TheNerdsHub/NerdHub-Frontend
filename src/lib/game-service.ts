import { api, type PageResult } from './api.ts'

export interface PartyPlay {
  minPlayers: number
  maxPlayers: number
  singleCopy: boolean
  mod?: { maxPlayers: number; allPlayers: boolean }
}

export interface GameEdition {
  id: string
  appid: number | null
  igdbId?: number
  itadId?: string
  name: string | null
  platformName: string | null
  librarySource: string | null
}

export interface GameMergeSuggestion {
  source: GameEdition
  target: GameEdition
  reason: 0 | 1 | 2
}

export interface MergeSuggestionPage {
  items: GameMergeSuggestion[]
  total: number
  page: number
  lastPage: number
  pageSize: number
}

export interface UnlinkedGame {
  id: string
  name: string | null
  appid: number | null
  platformName: string | null
  librarySource: string | null
  isPlayniteImport: boolean | null
  steamMatchIgnoredAt: string | null
  canBlacklist: boolean
}

export interface UnlinkedGamePage {
  items: UnlinkedGame[]
  total: number
  page: number
  lastPage: number
  igdbEnabled: boolean
}

export type MetadataQueue = 'all' | 'match' | 'igdb' | 'ignored'

export interface SteamMatch {
  appId: number
  name: string
  inCatalog: boolean
  similarity: number
}

export interface ManualBlacklistEntry {
  id: string
  name: string | null
  platform: string | null
  source: string | null
}

export interface IgdbMatch {
  id: number
  name: string
  slug: string | null
  year: number | null
  type: string | null
  platforms: string[] | null
  cover: string | null
}

export interface Storefront {
  name: string
  group: 'PC' | 'Console' | 'Third-party PC'
  priority: number
  url: string | null
}

export interface GameDetails {
  priceStore?: string
  storefronts?: Storefront[]
  usPrices?: {
    stale: boolean
    checkedAt: string
    offers: { store: Storefront; price: NonNullable<GameDetails['priceOverview']>; expiry: string | null }[]
  }
  id?: string
  appid: number | null
  name: string
  igdbId?: number
  itadId?: string
  notes?: string
  shortDescription?: string
  headerImage?: string
  platformName?: string
  librarySource?: string
  mergedAppIds?: number[]
  editionCount?: number
  editions?: GameEdition[]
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
  partyPlay?: PartyPlay | null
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

export type GameDetailsEdit = Partial<Pick<GameDetails, 'name' | 'platformName' | 'shortDescription' | 'notes'>>

export interface UserMapping {
  steamId: string
  username: string
  nickname?: string
  discordId?: string
}

export interface PlayniteImportResult {
  imported: number
  skipped: number
  duplicateRows: number
  missingIdentityRows: number
  blockedSteamRows: number
  blockedManualRows: number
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

export interface SteamWishlistPage {
  accounts: { steamId: string; name: string }[]
  steamId: string | null
  status: 'pending' | 'synced' | 'unavailable' | 'failed'
  syncedAt: string | null
  items: { appId: number; name: string | null; priority: number; addedAt: string | null; inCatalog: boolean }[]
}

export interface SteamAchievement {
  id: string
  name: string
  description: string | null
  icon: string | null
  iconGray: string | null
  hidden: boolean
}

export interface SteamAchievementProgress {
  steamId: string
  name: string
  status: 'synced' | 'unavailable' | 'failed'
  unlocks: { id: string; unlockedAt: string | null }[]
}

export function gameHref(game: Pick<GameDetails, 'id' | 'appid'>) {
  const key = game.appid || game.id
  return key ? `/games/${key}` : null
}

export const gameService = {
  getWishlists: (steamId: string, signal?: AbortSignal) =>
    api.get<SteamWishlistPage>(`/api/steam/wishlists?${new URLSearchParams({ steamId })}`, signal),

  startWishlistSync: () => api.post<{ operationId: string }>('/api/update-jobs', { kind: 'wishlists' }),

  getAchievements: (appId: number, signal?: AbortSignal) =>
    api.get<SteamAchievement[]>(`/api/steam/games/${appId}/achievements`, signal),

  getAchievementProgress: (appId: number, signal?: AbortSignal) =>
    api.get<SteamAchievementProgress[]>(`/api/steam/games/${appId}/achievement-progress`, signal),

  getUserMappings: () => api.get<UserMapping[]>('/api/Games/get-all-usernames'),

  addOrUpdateUserMapping: (mapping: UserMapping) =>
    api.post<{ message: string }>('/api/Games/add-or-update-user-mapping', mapping),

  createManualGame: (form: FormData) => api.post<GameDetails>('/api/Games/manual', form),

  searchSteam: (title: string, signal?: AbortSignal) =>
    api.get<{ id: number; name: string }[]>(`/api/Games/metadata/steam?${new URLSearchParams({ title })}`, signal),

  editDetails: (id: string, details: GameDetailsEdit) =>
    api.postEmpty(`/api/Games/by-id/${encodeURIComponent(id)}/details`, details),

  importPlaynite: (form: FormData) =>
    api.post<PlayniteImportResult>('/api/Games/playnite', form),

  getUnlinkedGames: (page: number, queue: MetadataQueue, sort: string, signal?: AbortSignal) =>
    api.get<UnlinkedGamePage>(`/api/Games/metadata/unlinked?${new URLSearchParams({ page: String(page), queue, sort })}`, signal),

  getPendingSteamIds: () => api.get<number[]>('/api/Games/metadata/pending-steam'),

  refreshPendingSteam: (ids: number[]) =>
    api.post<{ operationId: string }>('/api/Games/metadata/pending-steam', ids),

  searchSteamMatch: (id: string, title: string, signal?: AbortSignal) =>
    api.get<SteamMatch[]>(`/api/Games/metadata/by-id/${encodeURIComponent(id)}/steam?${new URLSearchParams({ title })}`, signal),

  linkSteamMatch: (id: string, appId: number, mergeExisting: boolean) =>
    api.postEmpty(`/api/Games/metadata/by-id/${encodeURIComponent(id)}/steam`, { appId, mergeExisting }),

  ignoreSteamMatch: (id: string) =>
    api.postEmpty(`/api/Games/metadata/by-id/${encodeURIComponent(id)}/ignore-steam-match`),

  restoreSteamMatch: (id: string) =>
    api.delete(`/api/Games/metadata/by-id/${encodeURIComponent(id)}/ignore-steam-match`),

  backfillItad: () => api.post<{ operationId: string }>('/api/update-jobs', { kind: 'itad-backfill' }),
  scanSteamMatches: () => api.post<{ operationId: string }>('/api/update-jobs', { kind: 'steam-match-review' }),

  getManualBlacklist: (signal?: AbortSignal) =>
    api.get<ManualBlacklistEntry[]>('/api/Games/metadata/manual-blacklist', signal),

  unblockManualGame: (id: string) => api.delete(`/api/Games/metadata/manual-blacklist/${encodeURIComponent(id)}`),

  blacklistAndDelete: (id: string) =>
    api.postEmpty(`/api/Games/metadata/by-id/${encodeURIComponent(id)}/blacklist-and-delete`),

  searchIgdb: (title: string, signal?: AbortSignal) =>
    api.get<IgdbMatch[]>(`/api/Games/metadata/igdb?${new URLSearchParams({ title })}`, signal),

  lookupIgdb: (id: string, signal?: AbortSignal) =>
    api.get<IgdbMatch[]>(`/api/Games/metadata/igdb?${new URLSearchParams({ id })}`, signal),

  linkIgdb: (id: string, igdbId: number) =>
    api.postEmpty(`/api/Games/metadata/by-id/${encodeURIComponent(id)}/igdb`, { igdbId }),

  getMergeSuggestions: (page: number, pageSize: number, signal?: AbortSignal) =>
    api.get<MergeSuggestionPage>(`/api/Games/merge-suggestions?${new URLSearchParams({
      page: String(page), pageSize: String(pageSize),
    })}`, signal),

  dismissMergeSuggestion: (sourceId: string, targetId: string) =>
    api.postEmpty('/api/Games/merge-suggestions/dismiss', { sourceId, targetId }),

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
      const items = result.items.filter(game => game.appid === Number(search) || game.mergedAppIds?.includes(Number(search)))
      return { items, total: items.length, hasMore: false }
    }
    return result
  },
  deleteGame: (id: number) => api.delete(`/api/Games/${id}`),
  deleteManualGame: (id: string) => api.delete(`/api/Games/by-id/${id}`),
  renameGame: (id: string, name: string) =>
    api.postEmpty(`/api/Games/by-id/${encodeURIComponent(id)}/title`, { name }),
  mergeGames: (sourceId: string, targetId: string) => api.postEmpty('/api/Games/merge', { sourceId, targetId }),
  setPartyPlay: (id: string, partyPlay: PartyPlay | null) =>
    api.postEmpty(`/api/Games/by-id/${encodeURIComponent(id)}/party-play`, { partyPlay }),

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
