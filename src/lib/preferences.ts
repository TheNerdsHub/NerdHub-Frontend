type PreferenceStorage = 'localStorage' | 'sessionStorage'

export function getPreference<T>(key: string, fallback: T, storage: PreferenceStorage = 'localStorage'): T {
  try {
    const value = window[storage].getItem(key)
    return value === null ? fallback : JSON.parse(value) as T
  } catch {
    return fallback
  }
}

export function savePreference<T>(key: string, value: T, storage: PreferenceStorage = 'localStorage') {
  try { window[storage].setItem(key, JSON.stringify(value)) }
  catch { /* Storage is optional in private browsing. */ }
}
