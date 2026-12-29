<script lang="ts">
  import { onMount } from 'svelte'
  import { availabilityScopes, type AvailabilityScope } from '#lib/jobs'
  import { editionLabel, gameService, type CatalogCard, type GameEdition } from '#lib/game-service'
  import { platforms } from '#lib/platforms'

  let { scope = $bindable('all'), editionId = $bindable(''), disabled = false }: {
    scope: AvailabilityScope; editionId: string; disabled?: boolean
  } = $props()
  let query = $state('')
  let results = $state<CatalogCard[]>()
  let editions = $state<GameEdition[]>()
  let page = $state(1)
  let more = $state(false)
  let loading = $state(false)
  let error = $state('')
  let request = 0

  function reset() {
    request++
    loading = false
    error = editionId = ''
    results = editions = undefined
  }

  async function search(next = 1) {
    if (!query.trim() || loading || disabled) return
    reset()
    const run = request
    loading = true
    try {
      const matches = await gameService.searchCatalog(query.trim(), next)
      if (request !== run) return
      results = matches.items
      page = next
      more = matches.hasMore
    } catch {
      if (request === run) error = 'Could not search the catalog. Try again.'
    } finally { if (request === run) loading = false }
  }

  async function choose(id: string, existing = false) {
    reset()
    const run = request
    loading = true
    try {
      const game = await gameService.getById(id)
      if (request !== run) return
      const options = game.editions?.length ? game.editions : [{
        ...game, id, platformName: game.platformName ?? null, librarySource: game.librarySource ?? null,
      }]
      editions = options.filter(option => option.igdbId)
      // Do not silently retarget a schedule to a different edition of a merged game.
      if (existing && editions.some(option => option.id === id)) editionId = id
      else if (existing) error = 'The saved edition no longer has an IGDB match. Select a linked edition.'
      else if (options.length === 1 && editions.length) editionId = id
    } catch {
      if (request === run) error = 'Could not load that edition. Search again to select a game.'
    } finally { if (request === run) loading = false }
  }

  onMount(() => {
    if (scope === 'edition' && editionId) void choose(editionId, true)
    return () => { request++ }
  })
</script>

<div class="control-stack">
  <label>Games to Refresh
    <select {disabled} bind:value={scope} onchange={reset}>
      {#each Object.entries(availabilityScopes) as [value, name]}<option {value}>{name}</option>{/each}
    </select>
  </label>
  {#if scope === 'missing'}
    <small>Check games without a usable link from IGDB, even if you added a store yourself.</small>
  {:else if scope === 'edition'}
    <div class="actions">
      <label>Game Title or Steam App ID
        <input type="search" {disabled} bind:value={query} oninput={reset}
          onkeydown={event => { if (event.key === 'Enter') { event.preventDefault(); void search() } }}>
      </label>
      <button type="button" disabled={disabled || !query.trim() || loading} onclick={() => search()}>Find Game</button>
    </div>
    {#if loading}<small role="status">Checking the catalog…</small>{/if}
    {#if error}<small role="alert" class="error">{error}</small>{/if}
    {#if results}
      <ul>
        {#each results as game}
          <li><button type="button" disabled={!game.id || disabled} onclick={() => game.id && choose(game.id)}>
            {game.name} {game.appid ? '· Steam ' + game.appid : game.platformName ? '· ' + game.platformName : ''}
          </button></li>
        {:else}<li>No games found. Try a different title.</li>{/each}
      </ul>
      {#if page > 1 || more}
        <div class="actions">
          <button type="button" disabled={disabled || page === 1} onclick={() => search(page - 1)}>Previous</button>
          <span>Page {page}</span>
          <button type="button" disabled={disabled || !more} onclick={() => search(page + 1)}>Next</button>
        </div>
      {/if}
    {:else if editions?.length}
      <label>Edition to Refresh
        <select bind:value={editionId} required {disabled}>
          <option value="">Choose an IGDB match</option>
          {#each editions as edition (edition.id)}
            <option value={edition.id}>{editionLabel(edition, $platforms.entries, true)} · IGDB {edition.igdbId} · {edition.id.slice(-6)}</option>
          {/each}
        </select>
      </label>
    {:else if editions && !error}
      <small role="status">Match this game to IGDB in Edit Game first.</small>
    {/if}
  {/if}
</div>

<style>
  .actions { align-items: end; }
  ul { list-style: none; margin: 0; padding: 0; max-block-size: 14rem; overflow: auto; }
  li + li { margin-top: .25rem; }
  li button { text-align: start; inline-size: 100%; }
  select { max-inline-size: 100%; }
</style>
