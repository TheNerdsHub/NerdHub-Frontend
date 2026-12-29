import { ownerAccess } from '#lib/session.svelte'
import { error } from '@sveltejs/kit'
import type { PageLoad } from './$types'
import { ApiError, ownerLabels, readJson, type GameDetails } from '#lib/catalog'

export const ssr = false

export const load: PageLoad = async ({ fetch, params, depends }) => {
  depends('nerdhub:catalog', 'nerdhub:game-details')
  const key = params.gameId
  const id = Number(key)
  const path = /^[0-9a-f]{24}$/i.test(key) ? `/api/Games/by-id/${key.toLowerCase()}`
    : /^\d+$/.test(key) && id > 0 && id <= 2147483647 ? `/api/Games/${id}` : null
  if (!path) error(404, 'Game not found')
  const labels = ownerAccess().then(allowed => allowed ? ownerLabels(fetch) : [])
  const owners = labels.catch(() => [])
  const ownerError = labels.then(() => false, () => true)
  try {
    return { game: await readJson<GameDetails>(fetch, path), owners, ownerError }
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 404) error(404, 'Game not found')
    error(503, 'Could not load this game')
  }
}
