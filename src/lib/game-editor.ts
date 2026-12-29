import { api } from './api.ts'
import { steamIgdbChanges } from './jobs.ts'
import { findPlatform, type PlatformEntry } from './platforms.ts'
import type { GameDetails, GameDetailsEdit, ImageEdit, ImageCredit } from './game-service.ts'

export type Credit = ImageCredit
export type Candidate = Credit & { imageId: string; url: string; suitable: boolean }
export type Choice = { edit: ImageEdit | 'restore'; url?: string; label: string }
export type Editor = {
  edition: GameDetails & { id: string }
  rootId: string
  manualFields: string[]
  sources: Record<string, string>
  defaults: Partial<GameDetails>
  excludedStoreIds: string[]
  storeLinksCleared?: boolean
  headerArt: Credit | null
  portraitArt: Credit | null
  igdbEnabled: boolean
  steamIgdbStatus?: string | null
  steamIgdbCandidates?: number[] | null
  steamGridDbEnabled: boolean
}
export type GridMatch = {
  game: { id: number; name: string; release_date: number | null; verified: boolean }
  matchToken: string
}
export type GridImage = { id: number; author: string; previewToken: string }
const gridPath = (id: string) => '/api/Games/by-id/' + encodeURIComponent(id) + '/steamgriddb'
export const searchGrid = (id: string, title: string, signal: AbortSignal) =>
  api.get<GridMatch[]>(gridPath(id) + '/search?' + new URLSearchParams({ title }), signal)
export function gridOptions(id: string, slot: 'header' | 'portrait' | 'hero', signal: AbortSignal, match?: GridMatch, page = 0) {
  const params = new URLSearchParams({ slot, page: String(page) })
  if (match) params.set('matchToken', match.matchToken)
  return api.get<{ items: GridImage[]; hasMore: boolean; filterInfo?: string }>(gridPath(id) + '?' + params, signal)
}
export const gridPreview = (id: string, image: GridImage) =>
  gridPath(id) + '/preview?' + new URLSearchParams({ key: image.previewToken })
export type Preview = {
  id: number; name: string; previousId: number | null; currentName: string; previewToken: string
  steamAppId?: number | null; steamEvidence?: 'exact' | 'unverified' | null; duplicateGameId?: string | null
  releaseDate: string | null; summary: string | null; systems: string[] | null; genres: string[] | null
  developers: string[] | null; publishers: string[] | null; stores: string[]; ambiguousStores?: string[]
  manualFields: string[]; header: Candidate | null; portrait: Candidate | null
}
export const loadEditor = (id: string, signal?: AbortSignal) =>
  api.get<Editor>(`/api/Games/by-id/${encodeURIComponent(id)}/editor`, signal)
export const loadArt = (id: string, signal?: AbortSignal) =>
  api.get<{ items: { candidates: Candidate[] }[] }>(`/api/Games/metadata/artwork?id=${encodeURIComponent(id)}`, signal)
export function steamCandidates(editor: Editor) {
  if (!editor.edition.appid || editor.edition.igdbId) return []
  return [...new Set(editor.steamIgdbCandidates?.filter(id => Number.isSafeInteger(id) && id > 0))]
}

// A reopened editor may resume a job started by a previous page. Ignore
// unrelated reports and results already present in the loaded draft.
export function steamReviewChanged(editor: Editor, result?: Record<string, unknown> | null) {
  const game = editor.edition
  if (!game.appid || game.igdbId || !result) return false
  const row = steamIgdbChanges(result).find(change => change.gameId === game.id && change.appId === game.appid)
  if (!row || row.status === 'failed') return false
  const ids = steamCandidates(editor)
  return row.status !== editor.steamIgdbStatus || ids.length !== row.igdbIds.length ||
    row.igdbIds.some((id, i) => id !== ids[i])
}

export async function previewLink(editor: Editor, igdbId: number) {
  const preview = await api.post<Preview>(`/api/Games/metadata/by-id/${encodeURIComponent(editor.edition.id)}/igdb-preview`,
    { igdbId, expectedRootId: editor.rootId, expectedRevision: editor.edition.editRevision })
  const { edition } = editor
  // A Steam preview has narrower effects. Only offer confirmation for the same
  // edition and provider identity the administrator is currently reviewing.
  if (!preview.previewToken || preview.id !== igdbId || (preview.previousId ?? null) !== (edition.igdbId ?? null) ||
    (preview.steamAppId ?? null) !== (edition.appid ?? null) ||
    (edition.appid && preview.steamEvidence !== 'exact' && preview.steamEvidence !== 'unverified'))
    throw new Error('This preview no longer matches the edition. Reopen the game and try again.')
  return preview
}

export const requirements = [
  ['pcRequirements', 'windows'], ['macRequirements', 'mac'], ['linuxRequirements', 'linux'],
] as const
export const listFields = [
  ['developers', 'Developers'], ['publishers', 'Publishers'], ['genres', 'Genres'], ['categories', 'Categories'],
] as const
export type Link = { name: string; url: string }
export type StoreDraft = { manual: Link[]; excludedStoreIds: string[] }
export function gameLinks(editor: Editor): StoreDraft {
  const manual = (editor.edition.storefronts ?? []).flatMap(row =>
    row.source === 'Manual' && row.url ? [{ name: row.name, url: row.url }] : [])
  return { manual, excludedStoreIds: [...(editor.excludedStoreIds ?? [])] }
}

// Overriding a hidden store re-enables it. Keep the original exclusions in the draft
// while the user types so discarding a new override restores the hidden state.
export function storePreview(editor: Editor, draft: StoreDraft, entries: PlatformEntry[]) {
  const automatic = editor.manualFields.includes('storefronts')
    ? editor.defaults.storefronts ?? [] : editor.edition.storefronts ?? []
  const overridden = new Set(draft.manual.map(row => findPlatform(entries, row.name, 'store')?.id).filter(Boolean))
  const excludedStoreIds = draft.excludedStoreIds.filter(id => !overridden.has(id))
  const visible = automatic.filter(row => !row.storeId || !overridden.has(row.storeId) && !excludedStoreIds.includes(row.storeId))
  return { manual: draft.manual, excludedStoreIds, automatic, visible }
}
export function selectedSystems(game: GameDetails) {
  return Object.keys(game.platforms ?? {}).filter(id => game.platforms?.[id]).sort()
}
export function asLines(items: (string | { description: string })[] | null | undefined) {
  return (items ?? []).map(item => typeof item === 'string' ? item : item.description).join('\n')
}
function distinct(value: string) {
  const seen = new Set<string>()
  return value.split(/\r?\n/).map(line => line.trim()).filter(line => {
    const key = line.toLowerCase()
    if (!line || seen.has(key)) return false
    seen.add(key)
    return true
  })
}
function text(value: string | null | undefined) {
  return (value ?? '').replace(/\r\n/g, '\n').trim()
}

// Compare only rendered controls, so a partial editor, an old provider format or a
// hidden system can never turn an unrelated change into a manual override.
export function metadataEdits(form: FormData, editor: Editor, restore: string[], systems: string[], stores: StoreDraft,
  header?: Choice, portrait?: Choice): GameDetailsEdit {
  const game = editor.edition
  const changes: GameDetailsEdit = {}
  const resetting = new Set(restore)
  const get = (name: string) => text(String(form.get(name) ?? ''))
  const changed = (name: string) => form.has(name) && !resetting.has(name)
  for (const key of ['name', 'platformName', 'librarySource', 'shortDescription', 'notes', 'aboutTheGame',
    'detailedDescription', 'supportedLanguages', 'website', 'controllerSupport'] as const) {
    if (changed(key) && get(key) !== text(game[key])) changes[key] = get(key)
  }
  for (const [key] of [...listFields, ['searchAliases', 'Search Aliases']] as const) {
    if (changed(key) && get(key) !== text(asLines(game[key]))) changes[key] = distinct(get(key))
  }
  if (changed('releaseDate') &&
    (get('releaseDate') !== text(game.releaseDate?.date) || form.has('comingSoon') !== Boolean(game.releaseDate?.comingSoon))) {
    changes.releaseDate = { date: get('releaseDate'), comingSoon: form.has('comingSoon') }
  }
  for (const [key] of requirements) {
    if (!form.has(key + '-minimum') || resetting.has(key)) continue
    const minimum = get(key + '-minimum'), recommended = get(key + '-recommended')
    if (minimum !== text(game[key]?.minimum) || recommended !== text(game[key]?.recommended)) {
      changes[key] = { minimum, recommended }
    }
  }
  if (!resetting.has('platforms') && JSON.stringify([...systems].sort()) !== JSON.stringify(selectedSystems(game))) {
    changes.systems = systems
  }
  if (!resetting.has('storefronts')) {
    const saved = gameLinks(editor)
    const manual = stores.manual.map(({ name, url }) => ({ name: name.trim(), url: url.trim() }))
    const excluded = [...stores.excludedStoreIds].sort()
    if (JSON.stringify(manual) !== JSON.stringify(saved.manual) ||
      JSON.stringify(excluded) !== JSON.stringify(saved.excludedStoreIds.sort())) {
      if (!manual.length && !excluded.length && editor.manualFields.includes('storefronts')) resetting.add('storefronts')
      else {
        changes.storefronts = manual
        changes.excludedStoreIds = excluded
      }
    }
  }
  for (const [key, choice] of [['header', header], ['portrait', portrait]] as const) {
    if (choice?.edit === 'restore') resetting.add(key + 'Image')
    else if (choice) changes[key] = choice.edit
  }
  if (resetting.size) changes.restoreFields = [...resetting]
  return changes
}

export function readable(value: unknown): string {
  if (!value) return 'Empty'
  if (Array.isArray(value)) return value.map(row => row?.description ?? row?.name ?? row).join(', ') || 'Empty'
  if (typeof value === 'object') return Object.entries(value).filter(([, item]) => item)
    .map(([key, item]) => item === true ? key : String(item)).join(' · ') || 'Empty'
  return String(value)
}
