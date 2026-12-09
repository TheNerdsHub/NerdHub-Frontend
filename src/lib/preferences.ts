export function getPreference<T>(key: string, fallback: T): T {
  try {
    const value = window.localStorage.getItem(key)
    return value === null ? fallback : JSON.parse(value) as T
  } catch {
    return fallback
  }
}

export function savePreference<T>(key: string, value: T) {
  try { window.localStorage.setItem(key, JSON.stringify(value)) }
  catch { /* Storage is optional in private browsing. */ }
}
