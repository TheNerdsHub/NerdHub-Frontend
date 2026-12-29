import type { Run, JobProgress } from './jobs.ts'
import { api, type PageResult } from './api.ts'
import { cardLabel, findPlatform, type PlatformEntry } from './platforms.ts'

export interface PartyFreeVersion {
  store: string
  withAds: boolean
  adFreePrice?: string | null
  systems?: string[] | null
}

export interface PlayOptions {
  singleCopy: boolean
  connection?: 'online' | 'remote' | 'lan' | 'local' | 'wireless' | null
  stores?: string[] | null
  freeVersions?: PartyFreeVersion[] | null
  editionIds?: string[] | null
}

export interface PartyNativeMode extends PlayOptions {
  minPlayers: number
  maxPlayers: number
  connection: NonNullable<PlayOptions['connection']>
}

export interface PartyPlay extends PlayOptions {
  minPlayers?: number | null
  maxPlayers?: number | null
  solo?: boolean
  additionalModes?: PartyNativeMode[] | null
  mod?: Omit<PlayOptions, 'singleCopy'> & {
    singleCopy?: boolean | null
    minPlayers?: number | null
    maxPlayers: number
    allPlayers: boolean
    name?: string | null
    setupUrl?: string | null
    version?: string | null
  }
}

export interface GameOffer {
  store: string
  price?: GameDetails['priceOverview'] | null
  status: string
  country?: string | null
  observedAt?: string | null
  expiry?: string | null
  url?: string | null
  current: boolean
}

export interface MergePreview {
  revision: number
  titles: {
    name: string
    owners: number
    minutes: number
    editions: (GameEdition & { stores: string[]; totalPlaytimeMinutes: number })[]
  }[]
}

export interface MergeHistory {
  revision: number
  items: {
    revision: number
    source: string
    target: string
    editions: number
    actor: string
    at: string
    undoneAt?: string
    undoneBy?: string
    canUndo: boolean
  }[]
}

export interface GameEdition {
  availability?: GameDetails['availability']
  id: string
  editRevision: number
  partyPlay?: PartyPlay | null
  appid: number | null
  igdbId?: number
  itadId?: string
  name: string | null
  platformName: string | null
  librarySource: string | null
}

export function editionLabel(edition: GameEdition, entries: PlatformEntry[], review = false): string {
  const provider = edition.appid ? entries.find(entry => entry.id === 'steam') : null
  const platform = edition.appid ? (provider?.name ?? 'App') + ' ' + edition.appid : cardLabel(entries, edition.platformName)
  const source = review && !edition.appid && edition.librarySource
    ? findPlatform(entries, edition.librarySource, 'source')?.name ?? edition.librarySource : null
  return [edition.name || 'Untitled edition', platform, source && source !== platform ? 'From ' + source : null]
    .filter(Boolean).join(' · ')
}

export interface GameMergeSuggestion {
  source: GameEdition
  target: GameEdition
  reason: 0 | 1 | 2 | 3
  mod?: {
    edition: GameEdition
    baseEdition: GameEdition
    evidence: 'steam' | 'igdb' | 'parentName' | 'title' | 'partyPlay'
  }
}

export interface MergeSuggestionPage {
  items: GameMergeSuggestion[]
  total: number
  modCount: number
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
  steamIgdbStatus?: string | null
  steamIgdbCandidates?: number[] | null
  canBlacklist: boolean
}

export interface UnlinkedGamePage {
  items: UnlinkedGame[]
  total: number
  page: number
  lastPage: number
  igdbEnabled: boolean
}

export type MetadataQueue = 'all' | 'match' | 'igdb' | 'ignored' | 'steam-igdb'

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
  group: string
  source?: 'Manual' | 'IGDB' | 'Steam' | 'IsThereAnyDeal'
  productId?: string | null
  storeId?: string | null
  priority: number
  url: string | null
}

export interface OwnerLink {
  steamId: string
  platform: string
}

export interface GameDetails {
  availability?: { platforms: string[]; stores: string[] }
  ownerCount: number
  searchAliases?: string[]
  matchedAppId?: number
  matchedEditionId?: string
  bestOffer?: GameOffer
  steamOffer?: GameOffer
  editRevision: number
  editableManualOwners?: { name: string; playtimeMinutes: number | null }[]
  priceStore?: string
  priceExpiry?: string
  storefronts?: Storefront[]
  listings?: { store: Storefront; offer: GameOffer | null }[]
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
  shortDescription?: string | null
  headerImage?: string | null
  portraitImage?: string | null
  headerCredit?: ImageCredit
  portraitCredit?: ImageCredit
  supportedLanguages?: string | null
  website?: string | null
  platformName?: string
  librarySource?: string
  mergedAppIds?: number[]
  editionCount?: number
  editions?: GameEdition[]
  manualOwners?: { name: string; playtimeMinutes: number | null }[]
  ownerLinks?: OwnerLink[]
  ownerPlatforms?: Record<string, string[]>
  manualOwnerNames?: string[]
  capsuleImage?: string | null
  priceOverview?: {
    currency: string
    initial: number
    final: number
    discountPercent: number
    initialFormatted?: string
    finalFormatted?: string
  } | null
  priceObservation?: { status: string; country: string | null; checkedAt: string; observedAt?: string | null } | null
  isFree?: boolean | null
  platforms?: Record<string, boolean> | null
  genres?: { description: string }[] | null
  developers?: string[] | null
  publishers?: string[] | null
  metacritic?: { score: number } | null
  releaseDate?: { date: string | null; comingSoon: boolean } | null
  categories?: { description: string }[] | null
  partyPlay?: PartyPlay | null
  detailedDescription?: string | null
  aboutTheGame?: string | null
  controllerSupport?: string | null
  pcRequirements?: { minimum?: string | null; recommended?: string | null } | null
  macRequirements?: { minimum?: string | null; recommended?: string | null } | null
  linuxRequirements?: { minimum?: string | null; recommended?: string | null } | null
  ownedBy?: { steamId: string[] | null } | null
  playtimeByUser?: Record<string, {
    playtime_forever: number
    rtime_last_played: number
    playtime_windows_forever?: number
    playtime_mac_forever?: number
    playtime_linux_forever?: number
    playtime_deck_forever?: number
    playtime_disconnected?: number
  }> | null
  totalPlaytimeFormatted?: string
  lastPlayedDateFormatted?: string | null
  lastModifiedTime?: string
}

export type CatalogCard = Pick<GameDetails,
  'availability' |
  'id' | 'ownerCount' | 'editRevision' | 'appid' | 'matchedAppId' | 'priceExpiry' | 'mergedAppIds' | 'editionCount' | 'name' | 'shortDescription' |
  'headerImage' | 'platformName' | 'librarySource' | 'manualOwnerNames' | 'priceStore' | 'priceOverview' |
  'priceObservation' | 'isFree' | 'genres' | 'partyPlay' | 'ownedBy'>

export type ImageCredit = { source: string; imageId: string | null; width: number; height: number; author?: string; igdbId?: number; steamGridType?: 'hero' }
export function steamGridLink(id: string | number, kind?: string) {
  return 'https://www.steamgriddb.com/' + (kind === 'hero' ? 'hero/' : 'grid/') + encodeURIComponent(id)
}
export type ImageEdit = { action: 'remove' } | { action: 'upload'; upload: string } |
  { action: 'steamgriddb'; imageId: string } |
  { action: 'select'; igdbId: number; imageId: string }
export type GameDetailsEdit = Partial<Pick<GameDetails,
  'name' | 'searchAliases' | 'platformName' | 'librarySource' | 'shortDescription' | 'notes' | 'ownerLinks' |
  'detailedDescription' | 'aboutTheGame' | 'developers' | 'publishers' | 'supportedLanguages' | 'controllerSupport' |
  'website' | 'releaseDate' | 'pcRequirements' | 'macRequirements' | 'linuxRequirements'
>> & {
  systems?: string[]
  genres?: string[]
  categories?: string[]
  storefronts?: { name: string; url: string }[]
  excludedStoreIds?: string[]
  removeNamedOwners?: string[]
  restoreFields?: string[]
  expectedRootId?: string
  header?: ImageEdit
  portrait?: ImageEdit
}

export interface AccountMapping {
  steamId: string | null
  username: string
  nickname?: string | null
  discordId?: string | null
  primarySteamId?: string | null
  canLinkAsAlt?: boolean
  profileClaimed?: boolean | null
}

export type UserMapping = AccountMapping & { steamId: string }

export function hasSteamId(account: AccountMapping): account is UserMapping {
  return Boolean(account.steamId)
}

const getUserMappings = (includeProfileClaims = false) => api.get<AccountMapping[]>(
  '/api/Games/get-all-usernames' + (includeProfileClaims ? '?includeProfileClaims=true' : ''))

function accountSnapshot(account: AccountMapping) {
  return {
    steamId: account.steamId ?? null, discordId: account.discordId ?? null, primarySteamId: account.primarySteamId ?? null,
    username: account.username, nickname: account.nickname ?? null,
  }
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

export type Providers = { igdb: boolean; steamLibraries: boolean; itadPrices: boolean }

export const gameService = {
  providers: (signal?: AbortSignal) => api.get<Providers>('/api/Games/providers', signal),
  getWishlists: (steamId: string, signal?: AbortSignal) =>
    api.get<SteamWishlistPage>(`/api/steam/wishlists?${new URLSearchParams({ steamId })}`, signal),

  startWishlistSync: () => api.post<{ operationId: string }>('/api/update-jobs', { kind: 'wishlists' }),

  getAchievements: (appId: number, signal?: AbortSignal) =>
    api.get<SteamAchievement[]>(`/api/steam/games/${appId}/achievements`, signal),

  getAchievementProgress: (appId: number, signal?: AbortSignal) =>
    api.get<SteamAchievementProgress[]>(`/api/steam/games/${appId}/achievement-progress`, signal),

  getUserMappings,
  getSteamMappings: async () => (await getUserMappings()).filter(hasSteamId),

  addOrUpdateUserMapping: (mapping: AccountMapping, original: AccountMapping | null) =>
    api.post<{ message: string }>('/api/Games/add-or-update-user-mapping', {
      ...mapping, ...(original ? { expected: accountSnapshot(original) } : { createOnly: true }),
    }),

  setPrimarySteamAccount: (steamId: string, primarySteamId: string | null, original?: AccountMapping, primary?: AccountMapping) =>
    api.putEmpty(`/api/Games/accounts/${encodeURIComponent(steamId)}/primary`, {
      primarySteamId,
      ...(original && { expected: accountSnapshot(original) }),
      ...(primary && { expectedPrimary: accountSnapshot(primary) }),
    }),

  createManualGame: (form: FormData) => api.post<GameDetails>('/api/Games/manual', form),

  editDetails: (id: string, details: GameDetailsEdit, expectedRevision: number) =>
    api.postEmpty(`/api/Games/by-id/${encodeURIComponent(id)}/details`, { ...details, expectedRevision }),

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
  refreshAvailability: (options: { gameId: string } | { missingOnly?: boolean }) =>
    api.post<{ operationId: string }>('/api/update-jobs', { kind: 'availability', ...options }),
  matchSteamIgdb: (gameId?: string) => api.post<{ operationId: string }>('/api/update-jobs', { kind: 'steam-igdb', gameId }),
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

  linkIgdb: (id: string, igdbId: number, previewToken?: string) =>
    api.postEmpty(`/api/Games/metadata/by-id/${encodeURIComponent(id)}/igdb`, { igdbId, previewToken }),

  getMergeSuggestions: (page: number, pageSize: number, signal?: AbortSignal, modsOnly = false) =>
    api.get<MergeSuggestionPage>(`/api/Games/merge-suggestions?${new URLSearchParams({
      page: String(page), pageSize: String(pageSize),
      ...(modsOnly && { modsOnly: 'true' }),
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
    const result = await api.get<PageResult<CatalogCard>>(`/api/catalog?${new URLSearchParams({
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
  renameGame: (id: string, name: string, expectedRevision: number) =>
    api.postEmpty(`/api/Games/by-id/${encodeURIComponent(id)}/title`, { name, expectedRevision }),
  getById: (id: string, signal?: AbortSignal) => api.get<GameDetails>(`/api/Games/by-id/${encodeURIComponent(id)}`, signal),
  previewMerge: (pairs: { sourceId: string; targetId: string }[]) =>
    api.post<MergePreview>('/api/Games/merge-preview', pairs),
  mergeGames: (sourceId: string, targetId: string, expectedRevision: number) =>
    api.postEmpty('/api/Games/merge', { sourceId, targetId, expectedRevision }),
  mergeHistory: (signal?: AbortSignal) => api.get<MergeHistory>('/api/Games/merge-history', signal),
  undoMerge: (revision: number, expectedRevision: number) =>
    api.postEmpty('/api/Games/undo-merge', { revision, expectedRevision }),
  setPartyPlay: (id: string, partyPlay: PartyPlay | null, expectedRevision: number, expectedRootId: string) =>
    api.postEmpty(`/api/Games/by-id/${encodeURIComponent(id)}/party-play`, { partyPlay, expectedRevision, expectedRootId }),

  getBlacklist: (signal?: AbortSignal) => api.get<number[]>("/api/Games/blacklist", signal),
  addToBlacklist: (id: number) => api.post<{ added: number; alreadyListed: number }>('/api/Games/blacklist', id),
  removeFromBlacklist: (id: number) => api.delete(`/api/Games/blacklist/${id}`),

  blacklistUpdateFailures: (operationId: string, appIds: number[]) =>
    api.post<{ added: number; alreadyListed: number }>(
      `/api/update-jobs/${encodeURIComponent(operationId)}/blacklist`, appIds),

  listRuns: (signal?: AbortSignal) => api.get<Run[]>('/api/update-jobs?limit=100', signal),
  cancelRun: (id: string) => api.postEmpty(`/api/update-jobs/${encodeURIComponent(id)}/cancel`),
  retryRun: (id: string) => api.post<{ operationIds: string[] }>(`/api/update-jobs/${encodeURIComponent(id)}/retry`),
  getProgress: (operationId: string, signal?: AbortSignal) =>
    api.get<JobProgress>(`/api/update-jobs/${encodeURIComponent(operationId)}`, signal),
}
