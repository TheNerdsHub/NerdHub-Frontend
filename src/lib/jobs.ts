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

// A cleared edition picker must never turn a targeted refresh into a catalog-wide run.
export function availabilityTarget(scope: AvailabilityScope, id: string) {
  if (scope === 'all') return {}
  if (scope === 'missing') return { missingOnly: true }
  return /^[0-9a-f]{24}$/i.test(id) ? { gameId: id } : null
}

type AvailabilityChange = { gameId: string; name: string; added: string[]; issue?: string | null }

export function availabilityChanges(result: Record<string, unknown>): AvailabilityChange[] {
  if (typeof result.newStores !== 'number' || !Array.isArray(result.changes)) return []
  return result.changes.filter(row => row && typeof row.gameId === 'string' && /^[0-9a-f]{24}$/i.test(row.gameId)
    && typeof row.name === 'string' && Array.isArray(row.added) && row.added.every((store: unknown) => typeof store === 'string')
    && (row.issue == null || typeof row.issue === 'string'))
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
