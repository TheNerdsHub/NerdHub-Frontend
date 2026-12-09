export function libraryAppIds(input: string) {
  if (!input.trim()) return undefined
  const ids = input.split(',').map(value => value.trim()).map(value => /^\d+$/.test(value) ? Number(value) : NaN)
  if (ids.some(id => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
    throw new Error('App IDs must be positive whole numbers within the Steam App ID range.')
  }
  return ids
}

export function jobPollDelay(retryAfterSeconds?: number) {
  return Math.max(2, retryAfterSeconds ?? 0) * 1000
}
