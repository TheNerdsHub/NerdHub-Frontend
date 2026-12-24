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

export type JobProgress = {
  progress: number; phase: string; message: string; retryAfterSeconds?: number
  provider?: string; processed?: number; total?: number
  cancelRequestedAt?: string; result?: Record<string, unknown> | null
}
export type Run = {
  operationId: string; kind: string; queuedAt: string; startedAt?: string; completedAt?: string
  attempt: number; retryOf?: string; cancelRequestedAt?: string; progress: JobProgress
}
