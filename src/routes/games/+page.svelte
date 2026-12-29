<script lang="ts">
  import { goto, afterNavigate, invalidateAll } from '$app/navigation'
  import { navigating, page } from '$app/state'
  import { onDestroy } from 'svelte'
  import { availabilityOptions, catalogPage, ownerIndex, partyConnectionLabel, partyConnections, partyModes, parsePartyPlayers, sortOptions, type Facets } from '#lib/catalog'
  import { catalogHref, guestCatalogHref, saveCatalog, type CatalogCriteria } from '#lib/catalog-preferences'
  import { titleLabel } from '#lib/labels'
  import { availabilityIcon, platforms } from '#lib/platforms'
  import PlatformIcon from '#lib/ui/PlatformIcon.svelte'
  import GameCard from '#lib/ui/GameCard.svelte'
  import Library from '#lib/ui/Library.svelte'
  import Facet from '#lib/ui/Facet.svelte'
  import InfiniteGrid from '#lib/ui/InfiniteGrid.svelte'
  import Pager from '#lib/ui/Pager.svelte'
  import type { PageProps } from './$types'

  import { useSession } from '#lib/session.svelte'
  const session = useSession()
  let { data }: PageProps = $props()
  let search = $state('')
  let pendingCriteria = $state<CatalogCriteria | null>(null)
  let facets = $state.raw<Facets>()
  let owners = $state.raw<ReadonlyMap<string, string>>()
  const ownerOptions = $derived(facets?.owners?.map(value => ({ value, label: owners?.get(value) ?? value }))
    .sort((a, b) => a.label.localeCompare(b.label)))
  let timer: ReturnType<typeof setTimeout> | undefined
  const criteria = $derived(pendingCriteria ?? data.criteria)
  const availability = [
    ['availableOn', 'Available on', 'Search Platforms', 'Plays on any selected platform. Check Party Play for crossplay.'],
    ['availableFrom', 'Available from', 'Search Stores', 'Listed at any selected store, even without a price.'],
    ['ownedOn', 'Owned on', 'Search Owned Platforms', 'Someone owns a copy on any selected platform. This can be a different person from the owners you select.'],
  ] as const
  const unverified = $derived(criteria.partyMode === 'unverified')
  const emptyPartyRequirements = {
    partyPlayers: null, partyConnection: '', partySingleCopy: false, partyCrossplay: false,
  } as const
  const active = $derived([criteria.genres.length, criteria.owners.length, criteria.categories.length,
    criteria.availableOn.length, criteria.availableFrom.length, criteria.ownedOn.length,
    criteria.hideNoPrice, criteria.onlyOnSale, criteria.multiOwner, criteria.partyPlayers, criteria.partyConnection,
    criteria.partyMode, criteria.partySingleCopy, criteria.partyCrossplay].filter(Boolean).length)
  const toggles = [
    ['onlyOnSale', 'On Sale'], ['multiOwner', '2+ Owners'], ['hideNoPrice', 'Hiding Unpriced Steam Games'],
    ['partySingleCopy', 'Single Copy'], ['partyCrossplay', 'Crossplay'],
  ] as const
  const total = $derived(data.result?.total)
  const pastEnd = $derived(!data.result?.items.length && data.criteria.page > 1)

  $effect(() => {
    // Wait for hydration. A shallow change leaves the private URL in page.url
    // and history metadata, so replace the route itself.
    if ((!data.result && !data.failed) || session.loading || session.canReadOwners || navigating.to) return
    const target = guestCatalogHref(page.url)
    if (target) void goto(target, { replace: true, reset: false, state: page.state })
  })

  // Keep open menus mounted while a filter change reloads the grid.
  $effect(() => {
    let current = true
    void data.facets.then(values => { if (current) facets = values })
    void data.owners.then(values => { if (current) owners = ownerIndex(values).labels })
    return () => { current = false }
  })

  afterNavigate(({ type, from }) => {
    if (type === 'enter' || type === 'popstate' || from?.route.id !== '/games') {
      clearTimeout(timer)
      search = data.criteria.search
    }
    pendingCriteria = null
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
    void goto(destination, { replace: true, reset: false })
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
    apply({
      genres: [], categories: [], owners: [], onlyOnSale: false, multiOwner: false, hideNoPrice: false,
      availableOn: [], availableFrom: [], ownedOn: [],
      ...emptyPartyRequirements, partyMode: '',
    })
  }
</script>

<svelte:head><title>Game Library · NerdHub</title></svelte:head>

{#snippet searchBox()}
  <form class="catalog-controls" onsubmit={event => { event.preventDefault(); apply() }}>
    <label><span class="visually-hidden">Search Games</span><input type="search" placeholder="Search Games..." bind:value={search} oninput={changeSearch}></label>
  </form>
{/snippet}

{#snippet platformIcon(group: string)}
  <PlatformIcon icon={availabilityIcon($platforms.entries, group)} />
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
  {#if facets}
    <fieldset class="control-stack">
      <legend>Availability</legend>
      {#each availability as [key, label, searchLabel, hint]}
        {#if key !== 'ownedOn' || session.canReadOwners}
          <Facet {label} {searchLabel} {hint} icon={key === 'availableFrom' ? undefined : platformIcon} selected={criteria[key]}
            options={availabilityOptions(facets[key] ?? [], criteria[key])}
            change={values => apply({ [key]: values })} />
        {/if}
      {/each}
    </fieldset>
  {/if}
  <fieldset class="control-stack">
    <legend>Party Play</legend>
    <label>Number of Players
      <input type="number" min="2" max="2147483647" step="1" placeholder="Any" disabled={unverified} value={criteria.partyPlayers ?? ''}
        onchange={event => {
          const input = event.currentTarget
          if (input.reportValidity()) apply({ partyPlayers: parsePartyPlayers(input.value) })
        }}>
    </label>
    <label>Connection Type
      <select value={criteria.partyConnection} disabled={unverified} onchange={event =>
        apply({ partyConnection: event.currentTarget.value as CatalogCriteria['partyConnection'] })}>
        <option value="">Any Connection</option>
        {#each partyConnections as [key, label]}<option value={key}>{label}</option>{/each}
      </select>
    </label>
    <label>Play Mode
      <select value={criteria.partyMode} onchange={event => {
        const partyMode = event.currentTarget.value as CatalogCriteria['partyMode']
        apply(partyMode === 'unverified' ? { ...emptyPartyRequirements, partyMode } : { partyMode })
      }}>
        <option value="">Any Mode</option>
        {#each partyModes as [key, label]}<option value={key}>{label}</option>{/each}
      </select>
    </label>
    <label><input type="checkbox" checked={criteria.partySingleCopy} disabled={unverified}
      onchange={event => apply({ partySingleCopy: event.currentTarget.checked })}> Single Copy</label>
    <label><input type="checkbox" checked={criteria.partyCrossplay} disabled={unverified}
      onchange={event => apply({ partyCrossplay: event.currentTarget.checked })}> Crossplay</label>
    {#if unverified}<small>Shows games that still need a Party Play review.</small>{/if}
  </fieldset>
  {#if facets}
    <Facet label="All Tags" selected={criteria.genres} options={facets.genres.map(value => ({ value, label: titleLabel(value) }))}
      change={genres => apply({ genres })} />
    {#if session.canReadOwners && owners && ownerOptions}
      <Facet label="All Owners" selected={criteria.owners} options={ownerOptions} change={selected => apply({ owners: selected })} />
    {/if}
    <Facet label="All Categories" selected={criteria.categories}
      options={facets.categories.map(value => ({ value, label: titleLabel(value) }))} change={categories => apply({ categories })} />
  {/if}
  <button onclick={clearFilters} disabled={!active && !search}>Clear Filters</button>
{/snippet}

<Library title="Game Library" subtitle={total == null ? '' : `${total}/${data.result?.unfilteredTotal ?? total} Games`}
  storageKey="games" {active} {controls} mobileSearch={searchBox}>
  {#snippet actions()}
    {#if session.canReadOwners}<a class="button" href="/games/add">Add Game</a>{/if}
  {/snippet}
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
      {#if criteria.partyPlayers}
        <button onclick={() => apply({ partyPlayers: null })}>{criteria.partyPlayers} Players ×</button>
      {/if}
      {#if criteria.partyConnection}
        <button onclick={() => apply({ partyConnection: '' })}>
          {partyConnectionLabel(criteria.partyConnection)} ×
        </button>
      {/if}
      {#if criteria.partyMode}
        <button onclick={() => apply({ partyMode: '' })}>
          {partyModes.find(([value]) => value === criteria.partyMode)?.[1]} ×
        </button>
      {/if}
      {#each availability as [key, label]}
        {#if key !== 'ownedOn' || session.canReadOwners}
          {#each criteria[key] as value}
            <button onclick={() => apply({ [key]: criteria[key].filter(item => item !== value) })}>{label} {value} ×</button>
          {/each}
        {/if}
      {/each}
      {#each ['genres', 'categories'] as name}
        {@const key = name as 'genres' | 'categories'}
        {#each criteria[key] as value}
          <button onclick={() => apply({ [key]: criteria[key].filter(item => item !== value) })}>{titleLabel(value)} ×</button>
        {/each}
      {/each}
      {#if session.canReadOwners && owners}
        {#each criteria.owners as value}
          <button onclick={() => apply({ owners: criteria.owners.filter(item => item !== value) })}>{owners.get(value) ?? value} ×</button>
        {/each}
      {/if}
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
