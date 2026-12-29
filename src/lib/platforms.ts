import { writable } from 'svelte/store'
import { api } from './api.ts'

export type PlatformRole = 'platform' | 'source' | 'store' | 'system'
export type PickerRole = PlatformRole | 'copy' | 'profile'
export type PlatformRule = { role: PlatformRole; alias: string; platformId: string | null }
export type PlatformEntry = {
  id: string; name: string; order: number
  platform: boolean; source: boolean; store: boolean; system: boolean; showOnProfile: boolean
  hidden: boolean; retired: boolean; aliases: string[]; rules: PlatformRule[]
  cardLabel: string | null; systemLabel: string | null; storeLabel: string | null
  profileLabel: string | null; hint: string | null; group: string | null
}
type Registry = { revision: number; entries: PlatformEntry[] }
type State = Registry & { loading: boolean; error: string }

let pending: Promise<void> | undefined
const changedKey = 'nerdhub-platforms-updated'
const state = writable<State>({ entries: [], revision: 0, loading: true, error: '' }, () => {
  if (typeof window === 'undefined') return
  void loadPlatforms()
  const refresh = () => { void loadPlatforms() }
  const onStorage = (event: StorageEvent) => { if (event.key === changedKey) refresh() }
  window.addEventListener('focus', refresh)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener('focus', refresh)
    window.removeEventListener('storage', onStorage)
  }
})

export const platforms = { subscribe: state.subscribe }

export function loadPlatforms() {
  if (pending) return pending
  state.update(snapshot => ({ ...snapshot, loading: !snapshot.revision, error: '' }))
  pending = api.get<Registry>('/api/platforms').then(data => {
    state.set({ ...data, loading: false, error: '' })
  }).catch(() => {
    state.update(snapshot => ({ ...snapshot, loading: false, error: 'Could not load platforms and stores.' }))
  }).finally(() => { pending = undefined })
  return pending
}

export async function platformsChanged(revision: number) {
  if (pending) await pending
  await loadPlatforms()
  try { localStorage.setItem(changedKey, String(revision)) } catch { /* Other tabs revalidate on focus. */ }
}

export function spelling(value: string) {
  return value.replace(/[\s._-]/g, '').toLowerCase()
}

export function hasRole(entry: PlatformEntry, role: PickerRole): boolean {
  if (role === 'profile') return entry.showOnProfile
  if (role === 'copy') return entry.platform || entry.store || entry.source
  return entry[role]
}

export function choices(entries: PlatformEntry[], role: PickerRole) {
  return entries.filter(entry => !entry.retired && (!entry.hidden || role === 'profile') && hasRole(entry, role))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
}

export function aliases(entry: PlatformEntry, role: PickerRole): string[] {
  const values = [...entry.aliases]
  if (entry.store && entry.storeLabel && (role === 'store' || role === 'copy')) values.push(entry.storeLabel)
  if (entry.system && entry.systemLabel && role === 'system') values.push(entry.systemLabel)
  // Generic pickers have no edition context. A scoped spelling on another platform
  // would offer a different seller for the same search.
  for (const rule of entry.rules) {
    if (!rule.platformId && (role === rule.role || (role === 'copy' && rule.role !== 'system')))
      values.push(rule.alias)
  }
  return [...new Set(values)]
}

// Presentation only. The API resolves provider product identities and compatibility using its configuration revision.
export function findPlatform(entries: PlatformEntry[], value: string | null | undefined, role: PlatformRole) {
  if (!value) return undefined
  const key = spelling(value)
  return entries.find(entry => entry[role] && [entry.name, ...aliases(entry, role)]
    .some(alias => spelling(alias) === key))
}

export function cardLabel(entries: PlatformEntry[], name: string | null | undefined) {
  const entry = findPlatform(entries, name, 'platform')
  return entry?.cardLabel || entry?.name || name || ''
}

export function steamStore(entries: PlatformEntry[], appId: number) {
  const entry = entries.find(item => item.id === 'steam' && item.store)
  if (!entry || !Number.isSafeInteger(appId) || appId <= 0) return undefined
  return {
    storeId: entry.id, name: entry.storeLabel || entry.name, group: entry.group || '', priority: entry.order,
    url: 'https://store.steampowered.com/app/' + appId,
  }
}
