<script lang="ts">
  import { goto, afterNavigate, invalidateAll } from '$app/navigation'
  import { navigating, page } from '$app/state'
  import { onDestroy } from 'svelte'
  import { catalogPage, setCatalogLocation, sortOptions } from '#lib/catalog'
  import { catalogHref, saveCatalog, type CatalogCriteria } from '#lib/catalog-preferences'
  import { titleLabel } from '#lib/labels'
  import GameCard from '#lib/ui/GameCard.svelte'
  import Library from '#lib/ui/Library.svelte'
  import Facet from '#lib/ui/Facet.svelte'
  import InfiniteGrid from '#lib/ui/InfiniteGrid.svelte'
  import Pager from '#lib/ui/Pager.svelte'
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
  let search = $state('')
  let pendingCriteria = $state<CatalogCriteria | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  const criteria = $derived(pendingCriteria ?? data.criteria)
  const active = $derived([criteria.genres.length, criteria.owners.length, criteria.categories.length,
    criteria.hideNoPrice, criteria.onlyOnSale, criteria.multiOwner].filter(Boolean).length)
  const toggles = [
    ['onlyOnSale', 'On Sale'], ['multiOwner', '2+ Owners'], ['hideNoPrice', 'Hiding Unpriced Steam Games'],
  ] as const
  const total = $derived(data.result?.total)
  const pastEnd = $derived(!data.result?.items.length && data.criteria.page > 1)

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
    void goto(catalogHref({ ...data.criteria, page: next }))
  }

  function changeSearch() {
    clearTimeout(timer)
    timer = setTimeout(() => apply(), 200)
  }

  function clearFilters() {
    search = ''
    apply({ genres: [], categories: [], owners: [], onlyOnSale: false, multiOwner: false, hideNoPrice: false })
  }
</script>

<svelte:head><title>Game Library · NerdHub</title></svelte:head>

{#snippet searchBox()}
  <form class="catalog-controls" onsubmit={event => { event.preventDefault(); apply() }}>
    <label><span class="visually-hidden">Search Games</span><input type="search" placeholder="Search Games..." bind:value={search} oninput={changeSearch}></label>
  </form>
{/snippet}

{#snippet controls()}
  <div class="desktop-search">{@render searchBox()}</div>
  <label>Sort By
    <select value={criteria.sort} onchange={event => apply({ sort: event.currentTarget.value as CatalogCriteria['sort'], descending: true })}>
      {#each sortOptions as [key, label]}<option value={key}>{label}</option>{/each}
    </select>
  </label>
  <button onclick={() => apply({ descending: !criteria.descending })}>
    {criteria.descending ? '↓ Descending' : '↑ Ascending'}
  </button>
  <button aria-pressed={criteria.hideNoPrice} onclick={() => apply({ hideNoPrice: !criteria.hideNoPrice })}>
    {criteria.hideNoPrice ? 'Hiding Unpriced Steam Games' : 'Hide Unpriced Steam Games'}
  </button>
  <button aria-pressed={criteria.onlyOnSale} onclick={() => apply({ onlyOnSale: !criteria.onlyOnSale })}>On Sale</button>
  <button aria-pressed={criteria.multiOwner} onclick={() => apply({ multiOwner: !criteria.multiOwner })}>2+ Owners</button>
  {#await data.facets then facets}
    <Facet label="All Tags" selected={criteria.genres} options={facets.genres.map(value => ({ value, label: titleLabel(value) }))}
      change={genres => apply({ genres })} />
    {#await data.owners then owners}
      <Facet label="All Owners" selected={criteria.owners} options={facets.owners.map(value => {
        const user = owners.find(entry => entry.steamId === value)
        return { value, label: user?.nickname || user?.username || value }
      }).sort((a, b) => a.label.localeCompare(b.label))} change={selected => apply({ owners: selected })} />
    {/await}
    <Facet label="All Categories" selected={criteria.categories}
      options={facets.categories.map(value => ({ value, label: titleLabel(value) }))} change={categories => apply({ categories })} />
  {/await}
  <button onclick={clearFilters} disabled={!active && !search}>Clear Filters</button>
{/snippet}

<Library title="Game Library" subtitle={total == null ? '' : `${total}/${data.result?.unfilteredTotal ?? total} Games`}
  storageKey="games" {active} {controls} mobileSearch={searchBox}>
  {#await data.degraded then degraded}
    {#if degraded}<p role="alert">Some filters or owner names could not load. <button onclick={() => invalidateAll()}>Retry</button></p>{/if}
  {/await}
  {#if active || criteria.search}
    <div class="filter-list" aria-label="Active Filters">
      {#if criteria.search}<button onclick={() => { search = ''; apply() }}>Search “{criteria.search}” ×</button>{/if}
      {#each toggles as [key, label]}
        {#if criteria[key]}
          <button aria-label={key === 'hideNoPrice' ? 'Show Unpriced Steam Games' : 'Remove ' + label}
            onclick={() => apply({ [key]: false })}>{label} ×</button>
        {/if}
      {/each}
      {#each ['genres', 'categories'] as name}
        {@const key = name as 'genres' | 'categories'}
        {#each criteria[key] as value}
          <button onclick={() => apply({ [key]: criteria[key].filter(item => item !== value) })}>{titleLabel(value)} ×</button>
        {/each}
      {/each}
      {#await data.owners then owners}
        {#each criteria.owners as value}
          {@const owner = owners.find(entry => entry.steamId === value)}
          <button onclick={() => apply({ owners: criteria.owners.filter(item => item !== value) })}>{owner?.nickname || owner?.username || value} ×</button>
        {/each}
      {/await}
    </div>
  {/if}
  {#if data.failed}
    <p role="alert">Could not connect to the game catalog.</p>
    <button onclick={() => invalidateAll()}>Try Again</button>
  {:else if !data.result}
    <p class="muted" role="status">Loading games…</p>
    <div class="grid games-grid" aria-hidden="true">{#each Array(12) as _}<div class="placeholder"></div>{/each}</div>
  {:else}
    {@const result = data.result}
    {#if result.items.length}
      {#key result}
        <div role="region" aria-label="Game Results" aria-busy={navigating.to?.route.id === '/games'}>
          <InfiniteGrid first={result} start={data.criteria.page} label="games" goFirst={() => changePage(1)}
            identify={game => game.id ?? game.appid ?? game.name}
            load={next => catalogPage(fetch, { ...data.criteria, page: next })}>
            {#snippet children(items)}
              <div class="grid games-grid">
                {#each items as game, position (game.id ?? game.appid ?? game.name)}
                  <GameCard {game} owners={data.owners} priority={position === 0} />
                {/each}
              </div>
            {/snippet}
          </InfiniteGrid>
        </div>
      {/key}
    {:else}
      <div class="panel centered">
        <p>{pastEnd ? 'This page is outside the available results.' : data.criteria.search
          ? `No games match “${data.criteria.search}”.` : 'No games match these filters.'}</p>
        {#if active || search}<button onclick={clearFilters}>Reset Filters</button>{/if}
      </div>
      {#if pastEnd}<Pager page={data.criteria.page} total={result.total} hasMore={result.hasMore} change={changePage} />{/if}
    {/if}
  {/if}
</Library>
