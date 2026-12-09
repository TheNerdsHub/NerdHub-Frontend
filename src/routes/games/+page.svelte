<script lang="ts">
  import { goto, afterNavigate, invalidateAll } from '$app/navigation'
  import { navigating, page } from '$app/state'
  import { onDestroy } from 'svelte'
  import { setCatalogLocation, sortOptions } from '#lib/catalog'
  import { saveCatalog, type CatalogCriteria } from '#lib/catalog-preferences'
  import GameCard from '#lib/ui/GameCard.svelte'
  import Library from '#lib/ui/Library.svelte'
  import Facet from '#lib/ui/Facet.svelte'
  import Pager from '#lib/ui/Pager.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  let search = $state('')
  let pendingCriteria = $state<CatalogCriteria | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  const criteria = $derived(pendingCriteria ?? data.criteria)

  afterNavigate(({ type, from }) => {
    if (type === 'enter' || type === 'popstate' || from?.route.id !== '/games') {
      clearTimeout(timer)
      search = data.criteria.search
    }
    pendingCriteria = null
    setCatalogLocation(page.url)
  })
  onDestroy(() => clearTimeout(timer))

  function apply(patch: Partial<CatalogCriteria> = {}) {
    clearTimeout(timer)
    const next = { ...criteria, page: 1, search: search.trim(), ...patch }
    const destination = saveCatalog(next)
    if (destination === page.url.pathname + page.url.search && !navigating.to) {
      if (data.criteria.search !== next.search || JSON.stringify(data.criteria) !== JSON.stringify(next)) void invalidateAll()
      return
    }
    pendingCriteria = next
    void goto(destination, { replaceState: true, reset: false })
  }

  function changePage(next: number) {
    const url = new URL(page.url.href)
    if (next === 1) url.searchParams.delete('page')
    else url.searchParams.set('page', String(next))
    void goto(url.pathname + url.search)
  }

  function changeSearch() {
    clearTimeout(timer)
    timer = setTimeout(() => apply(), 200)
  }

  function clearFilters() {
    search = ''
    apply({ genres: [], categories: [], owners: [], onlyOnSale: false, multiOwner: false, hideNoPrice: true })
  }
</script>

<svelte:head><title>Game Library · NerdHub</title></svelte:head>

{#snippet searchBox()}
  <form class="catalog-controls" onsubmit={event => { event.preventDefault(); apply() }}>
    <label>Search games<input type="search" placeholder="Search games..." bind:value={search} oninput={changeSearch}></label>
  </form>
{/snippet}

{#snippet controls()}
  <div class="desktop-search">{@render searchBox()}</div>
  <label>Sort by
    <select value={criteria.sort} onchange={event => apply({ sort: event.currentTarget.value as CatalogCriteria['sort'], descending: true })}>
      {#each sortOptions as [key, label]}<option value={key}>{label}</option>{/each}
    </select>
  </label>
  <button aria-pressed={criteria.descending} onclick={() => apply({ descending: !criteria.descending })}>
    {criteria.descending ? 'Descending' : 'Ascending'}
  </button>
  <button aria-pressed={criteria.hideNoPrice} onclick={() => apply({ hideNoPrice: !criteria.hideNoPrice })}>
    {criteria.hideNoPrice ? 'Excluding N/A Prices' : 'Exclude N/A Prices'}
  </button>
  <button aria-pressed={criteria.onlyOnSale} onclick={() => apply({ onlyOnSale: !criteria.onlyOnSale })}>On Sale</button>
  <button aria-pressed={criteria.multiOwner} onclick={() => apply({ multiOwner: !criteria.multiOwner })}>2+ Owners</button>
  {#await data.facets then facets}
    <Facet label="All Tags" selected={criteria.genres} options={facets.genres.map(value => ({ value, label: value }))}
      change={genres => apply({ genres })} />
    {#await data.owners then owners}
      <Facet label="All Owners" selected={criteria.owners} options={facets.owners.map(value => {
        const user = owners.find(entry => entry.steamId === value)
        return { value, label: user?.nickname || user?.username || value }
      }).sort((a, b) => a.label.localeCompare(b.label))} change={selected => apply({ owners: selected })} />
    {/await}
    <Facet label="All Categories" selected={criteria.categories}
      options={facets.categories.map(value => ({ value, label: value }))} change={categories => apply({ categories })} />
  {/await}
  <button onclick={clearFilters}>Clear filters</button>
{/snippet}

<Library title="Game Library" subtitle={data.result?.total == null ? 'Games' : `${data.result.total} Games`}
  storageKey="games" {controls} mobileSearch={searchBox}>
  {#if data.failed}
    <p role="alert">Could not connect to the game catalog.</p>
  {:else if !data.result}
    <p class="muted" role="status">Loading games…</p>
    <div class="grid" aria-hidden="true">{#each Array(8) as _}<div class="placeholder"></div>{/each}</div>
  {:else}
    {@const result = data.result}
    <div class="grid" aria-label="Game results" aria-busy={navigating.to?.route.id === '/games'}>
      {#each result.items as game (game.id ?? game.appid ?? game.name)}
        <GameCard {game} owners={data.owners} />
      {/each}
    </div>
    {#if !result.items.length}<p>No records matching “{data.criteria.search}”</p>{/if}
    <Pager page={data.criteria.page} total={result.total} hasMore={result.hasMore} change={changePage} />
  {/if}
</Library>
