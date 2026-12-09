import { browser } from '$app/env'
import { ownerLabels, readJson, type GameDetails } from '#lib/catalog'
import type { PageLoad } from './$types'

export const prerender = true

export const load: PageLoad = ({ fetch }) => ({
  featured: browser ? readJson<GameDetails[]>(fetch, '/api/catalog/featured').catch(() => null) : null,
  owners: browser ? ownerLabels(fetch).catch(() => []) : Promise.resolve([]),
})
