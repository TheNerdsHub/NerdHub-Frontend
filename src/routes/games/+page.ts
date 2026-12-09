import { browser } from '$app/env'
import type { PageLoad } from './$types'
import { catalogCriteria, catalogPage, emptyFacets, ownerLabels, readJson, type Facets } from '#lib/catalog'
import { restoreCatalog } from '#lib/catalog-preferences'

export const prerender = true

export const load: PageLoad = async ({ fetch, url }) => {
  if (!browser) {
    return {
      criteria: catalogCriteria(new URL('http://localhost/games')),
      result: null, failed: false, facets: Promise.resolve(emptyFacets), owners: Promise.resolve([]),
    }
  }

  const criteria = restoreCatalog(new URL(url.href))
  // Keep the previous catalog visible until the new grid is ready. The owner
  // and facet requests can complete independently of the route.
  const facets = readJson<Facets>(fetch, '/api/catalog/filters').catch(() => emptyFacets)
  const owners = ownerLabels(fetch).catch(() => [])
  const result = await catalogPage(fetch, criteria).catch(() => null)
  return {
    criteria, result, failed: result === null, facets, owners,
  }
}
