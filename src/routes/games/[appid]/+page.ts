import { error } from '@sveltejs/kit'
import type { PageLoad } from './$types'
import { ApiError, ownerLabels, readJson, type GameDetails } from '#lib/catalog'

export const ssr = false

export const load: PageLoad = async ({ fetch, params }) => {
  const id = Number(params.appid)
  if (!/^\d+$/.test(params.appid) || id < 1 || id > 2147483647) error(404, 'Game not found')
  const owners = ownerLabels(fetch).catch(() => [])
  try {
    return { game: await readJson<GameDetails>(fetch, `/api/Games/${id}`), owners }
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 404) error(404, 'Game not found')
    error(503, 'Could not load this game')
  }
}
