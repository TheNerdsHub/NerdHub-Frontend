import { api } from './api.ts'
import { findPlatform, type PlatformEntry } from './platforms.ts'

type StoreSearch = { storeId: string; name: string; url: string }
export type StoreCandidate = StoreSearch & {
  igdbId: number; title: string; reason: string; platforms: string[]; releaseDate?: string | null
}
export type StoreReview = { title: string; candidates: StoreCandidate[]; searches: StoreSearch[] }

export function reviewStores(game: { id: string; editRevision: number }, title: string, signal: AbortSignal) {
  const query = new URLSearchParams({ expectedRevision: String(game.editRevision) })
  if (title.trim()) query.set('title', title.trim())
  return api.get<StoreReview>(`/api/Games/by-id/${encodeURIComponent(game.id)}/store-suggestions?${query}`, signal)
}

// Recheck the draft as the editor adds, changes or removes links after a search.
export function remainingStores(review: StoreReview, entries: PlatformEntry[],
  existing: { name: string }[], excludedStoreIds: string[]) {
  const skip = new Set(excludedStoreIds)
  for (const link of existing) {
    const store = findPlatform(entries, link.name, 'store')
    if (store) skip.add(store.id)
  }
  const missing = (item: StoreSearch) => !skip.has(item.storeId) &&
    entries.some(entry => entry.id === item.storeId && entry.store && !entry.hidden && !entry.retired)
  return { candidates: review.candidates.filter(missing), searches: review.searches.filter(missing) }
}
