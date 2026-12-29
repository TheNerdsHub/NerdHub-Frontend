import { api } from './api.ts'
import { spelling, type PlatformEntry, type PlatformRole } from './platforms.ts'

export type Entry = PlatformEntry & {
  domains: string[]
  mergeSuffixes: string[]
  pricePlatforms: string[]
  priceLookup: boolean
  priceOffers: boolean
  otherRetailers: boolean
}

export type ImportedLabel = {
  role: PlatformRole | 'copy'
  label: string
  platform: string | null
  entryId: string | null
  ambiguous?: boolean
  games: number
  examples: string[]
}

export type Directory = {
  revision: number
  entries: Entry[]
  canUndo: boolean
  labels: ImportedLabel[]
}

export type Impact = { token: string; games: number; compatibility: number; handles: number; examples: string[] }

export const roleLabels = {
  platform: 'Platform', source: 'Library Source', store: 'Storefront', system: 'Supported System',
} as const
export const roles = Object.keys(roleLabels) as PlatformRole[]

export const directory = {
  read: (signal?: AbortSignal) => api.get<Directory>('/api/platforms/admin', signal),
  preview: (revision: number, entries?: Entry[]) =>
    api.post<Impact>('/api/platforms/preview', { revision, entries, undo: entries === undefined }),
  save: (token: string) => api.put<{ revision: number }>('/api/platforms', { token }),
}

export function emptyEntry(from?: ImportedLabel): Entry {
  const label = from?.label ?? ''
  return {
    id: '', name: label.slice(0, 80), order: 0,
    platform: !from || from.role === 'platform', source: from?.role === 'source' || from?.role === 'copy',
    store: from?.role === 'store', system: from?.role === 'system', showOnProfile: false,
    hidden: false, retired: false, aliases: label.length > 80 ? [label] : [], rules: [],
    cardLabel: null, systemLabel: null, storeLabel: null, profileLabel: null, hint: null, group: null,
    mergeSuffixes: [], domains: [], pricePlatforms: [], priceLookup: false, priceOffers: false, otherRetailers: false,
  }
}

export function stableId(name: string) {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48).replace(/^-|-$/g, '')
}

export function list(text: string) {
  return [...new Set(text.split('\n').map(value => value.trim()).filter(Boolean))]
}

// Only change the selected role and context. A shared alias must continue to resolve for all its other roles.
export function remap(entries: Entry[], label: ImportedLabel, target: string, platformId: string | null) {
  const previous = entries.find(entry => entry.id === label.entryId)
  const next = entries.find(entry => entry.id === target)
  const role = label.role === 'copy'
    ? (['source', 'platform', 'store'] as const).find(key => (next ?? previous)?.[key]) ?? 'source'
    : label.role
  const key = spelling(label.label)
  if (platformId && !target && !previous?.rules.some(rule =>
    rule.role === role && rule.platformId === platformId && spelling(rule.alias) === key))
    throw new Error('This mapping applies to every platform. Uncheck the platform option to remove it.')
  return entries.map(entry => {
    const rules = entry.rules.filter(rule =>
      rule.role !== role || rule.platformId !== platformId || spelling(rule.alias) !== key)
    let aliases = entry.aliases
    if (!platformId && entry[role] && entry.id !== target) {
      if (spelling(entry.name) === key ||
        (role === 'store' && spelling(entry.storeLabel ?? '') === key) ||
        (role === 'system' && spelling(entry.systemLabel ?? '') === key)) {
        throw new Error('This spelling is an entry name. Rename that entry first or choose a platform-specific mapping.')
      }
      if (aliases.some(alias => spelling(alias) === key)) {
        aliases = aliases.filter(alias => spelling(alias) !== key)
        for (const other of roles.filter(key => key !== role && entry[key]))
          rules.push({ role: other, alias: label.label, platformId: null })
      }
    }
    if (entry.id === target) rules.push({ role, alias: label.label, platformId })
    return { ...entry, aliases, rules }
  })
}
