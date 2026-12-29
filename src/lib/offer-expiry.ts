// Translate the server's earliest future expiry into local time. Absolute
// client timestamps could otherwise reject valid offers on a skewed clock.
export function nextOfferExpiry(values: (string | null | undefined)[], serverTime: number) {
  const now = Date.now()
  const base = Number.isFinite(serverTime) ? serverTime : now
  let deadline = Infinity
  for (const value of values) {
    const expiry = value ? Date.parse(value) : NaN
    if (expiry > base) deadline = Math.min(deadline, now + expiry - base)
  }
  return deadline
}

export function onOfferExpiry(deadline: number, refresh: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  function schedule() {
    // Browser timeout values are signed 32-bit milliseconds.
    const delay = Math.max(0, Math.min(deadline - Date.now(), 2_147_483_647))
    timer = setTimeout(() => Date.now() < deadline ? schedule() : refresh(), delay)
  }
  if (Number.isFinite(deadline)) schedule()
  return () => clearTimeout(timer)
}
