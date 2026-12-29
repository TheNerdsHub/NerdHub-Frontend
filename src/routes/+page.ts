import { ownerAccess } from '#lib/session.svelte'
import { browser } from '$app/env'
import { ownerLabels, readJson, type CatalogCard } from '#lib/catalog'
import type { PageLoad } from './$types'

export const prerender = true

export const load: PageLoad = ({ fetch, depends }) => {
  depends('nerdhub:catalog')
  return {
    featured: browser ? readJson<CatalogCard[]>(fetch, '/api/catalog/featured').catch(() => null) : null,
    owners: browser ? ownerAccess().then(allowed => allowed ? ownerLabels(fetch) : []).catch(() => []) : Promise.resolve([]),
  }
}
