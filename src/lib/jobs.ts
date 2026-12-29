export function libraryAppIds(input: string) {
  if (!input.trim()) return undefined
  const ids = input.split(',').map(value => value.trim()).map(value => /^\d+$/.test(value) ? Number(value) : NaN)
  if (ids.some(id => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
    throw new Error('App IDs must be positive whole numbers within the Steam App ID range.')
  }
  return ids
}

export function jobPollDelay(retryAfterSeconds?: number, failures = 0) {
  return Math.min(30, Math.max(2 * 2 ** Math.min(4, failures), retryAfterSeconds ?? 0)) * 1000
}

export const availabilityScopes = {
  all: 'All IGDB matches',
  missing: 'Missing IGDB links only',
  edition: 'One edition',
} as const

export type AvailabilityScope = keyof typeof availabilityScopes

export const steamIgdbScopes = {
  all: 'All Steam games missing an IGDB match',
  edition: 'One Steam edition',
} as const

export const steamIgdbQueue = '/admin?section=games&tool=matches&queue=steam-igdb'
export const matchSteamLabel = 'Match Steam Games to IGDB'
const editionId = /^[0-9a-f]{24}$/i

export function steamIgdbReview(id: string) {
  return editionId.test(id) ? '/games/' + id.toLowerCase() + '?review=igdb' : undefined
}

// A cleared edition picker must never turn a targeted refresh into a catalog-wide run.
export function availabilityTarget(scope: AvailabilityScope, id: string, matchSteam = false) {
  if (scope === 'all') return {}
  if (scope === 'missing') return matchSteam ? null : { missingOnly: true }
  return editionId.test(id) ? { gameId: id } : null
}

type AvailabilityChange = { gameId: string; name: string; added: string[]; issue?: string | null }

export function availabilityChanges(result: Record<string, unknown>): AvailabilityChange[] {
  if (typeof result.newStores !== 'number' || !Array.isArray(result.changes)) return []
  return result.changes.filter(row => row && typeof row.gameId === 'string' && editionId.test(row.gameId)
    && typeof row.name === 'string' && Array.isArray(row.added) && row.added.every((store: unknown) => typeof store === 'string')
    && (row.issue == null || typeof row.issue === 'string'))
}

const steamIgdbStatuses = {
  linked: 'Linked',
  ambiguous: 'Check possible matches',
  duplicate: 'Another edition shares this IGDB match',
  conflict: 'Check the saved IGDB match',
  unmatched: 'No exact match',
  failed: 'Check failed',
} as const

type SteamIgdbChange = {
  gameId: string; name: string; appId: number
  status: keyof typeof steamIgdbStatuses; igdbIds: number[]
}

export function steamIgdbStatus(status?: string | null) {
  return status && Object.hasOwn(steamIgdbStatuses, status)
    ? steamIgdbStatuses[status as keyof typeof steamIgdbStatuses] : 'Not checked yet'
}

export function steamIgdbChanges(result: Record<string, unknown>): SteamIgdbChange[] {
  if (typeof result.linked !== 'number' || !Array.isArray(result.changes)) return []
  return result.changes.filter(row => row && typeof row.gameId === 'string' && editionId.test(row.gameId)
    && typeof row.name === 'string' && Number.isInteger(row.appId) && row.appId > 0 && row.appId <= 2147483647
    && typeof row.status === 'string' && Object.hasOwn(steamIgdbStatuses, row.status)
    && Array.isArray(row.igdbIds) && row.igdbIds.every((id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0))
}

export type JobProgress = {
  progress: number; phase: string; message: string; retryAfterSeconds?: number
  provider?: string; processed?: number; total?: number
  cancelRequestedAt?: string; result?: Record<string, unknown> | null
}
export type Run = {
  operationId: string; kind: string; queuedAt: string; startedAt?: string; completedAt?: string
  attempt: number; retryOf?: string; cancelRequestedAt?: string; progress: JobProgress
}
