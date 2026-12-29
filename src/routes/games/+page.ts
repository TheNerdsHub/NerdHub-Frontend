import { ownerAccess } from '#lib/session.svelte'
import { browser } from '$app/env'
import type { PageLoad } from './$types'
import { catalogCriteria, catalogPage, emptyFacets, ownerLabels, readJson, type Facets } from '#lib/catalog'
import { restoreCatalog } from '#lib/catalog-preferences'

export const prerender = true

export const load: PageLoad = async ({ fetch, url, depends }) => {
  depends('nerdhub:catalog')
  if (!browser) {
    return {
      criteria: catalogCriteria(new URL('http://localhost/games')),
      result: null, failed: false, facets: Promise.resolve(emptyFacets), owners: Promise.resolve([]), degraded: Promise.resolve(false),
    }
  }

  const criteria = restoreCatalog(new URL(url.href))
  const access = ownerAccess()
  if ((criteria.owners.length || criteria.ownedOn.length) && !await access) {
    criteria.owners = []
    criteria.ownedOn = []
  }
  // Keep the previous catalog visible until the new grid is ready. The owner
  // and facet requests can complete independently of the route.
  const cards = catalogPage(fetch, criteria).catch(() => null)
  let failed = false
  const facets = readJson<Facets>(fetch, '/api/catalog/filters').catch(() => { failed = true; return emptyFacets })
  const owners = access.then(allowed => allowed ? ownerLabels(fetch) : []).catch(() => { failed = true; return [] })
  const degraded = Promise.all([facets, owners]).then(() => failed)
  const result = await cards
  return {
    criteria, result, failed: result === null, facets, owners, degraded,
  }
}
