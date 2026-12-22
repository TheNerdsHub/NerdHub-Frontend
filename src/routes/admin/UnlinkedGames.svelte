<script lang="ts">
  import { tick } from 'svelte'
  import { invalidateReads } from '#lib/catalog'
  import { gameHref, gameService, type IgdbMatch, type UnlinkedGame, type UnlinkedGamePage } from '#lib/game-service'

  let { refresh }: { refresh: number } = $props()
  let request = $state({ page: 1 })
  let result = $state<UnlinkedGamePage>()
  let selected = $state<UnlinkedGame>()
  let searchInput = $state<HTMLInputElement>()
  let title = $state('')
  let matches = $state<IgdbMatch[] | null>(null)
  let searchRequest: AbortController | undefined
  let loading = $state(true)
  let searching = $state(false)
  let saving = $state(false)
  let loadError = $state('')
  let actionError = $state('')
  let notice = $state('')
  const scan = $derived({ page: request.page, refresh, request })

  $effect(() => {
    const controller = new AbortController()
    void load(scan.page, controller.signal)
    return () => controller.abort()
  })
  $effect(() => () => searchRequest?.abort())

  async function load(page: number, signal: AbortSignal) {
    loading = true
    loadError = ''
    try {
      const data = await gameService.getUnlinkedGames(page, signal)
      if (signal.aborted) return
      result = data
      if (selected && !data.items.some(game => game.id === selected?.id && !game.appid)) close()
    } catch (error) {
      if (!signal.aborted) loadError = error instanceof Error ? error.message : 'Could not load unlinked games.'
    } finally {
      if (!signal.aborted) loading = false
    }
  }

  function close() {
    searchRequest?.abort()
    selected = undefined
    searching = false
    matches = null
    actionError = ''
  }

  async function find(game: UnlinkedGame) {
    close()
    selected = game
    title = game.name ?? ''
    notice = ''
    void search()
    await tick()
    searchInput?.focus()
  }

  async function search(event?: SubmitEvent) {
    event?.preventDefault()
    const query = title.trim()
    if (!query) return
    searchRequest?.abort()
    const controller = new AbortController()
    searchRequest = controller
    matches = null
    actionError = ''
    searching = true
    try {
      const data = await gameService.searchIgdb(query, controller.signal)
      if (!controller.signal.aborted) matches = data
    } catch (error) {
      if (!controller.signal.aborted) actionError = error instanceof Error ? error.message : 'Could not search IGDB.'
    } finally {
      if (!controller.signal.aborted) searching = false
    }
  }

  async function link(match: IgdbMatch) {
    if (!selected || saving) return
    const game = selected
    saving = true
    actionError = ''
    try {
      await gameService.linkIgdb(game.id, match.id)
      invalidateReads('/api/catalog', '/api/Games/')
      close()
      notice = `Linked ${game.name ?? 'game'} to ${match.name} on IGDB.`
      request = { page: result?.page ?? 1 }
    } catch (error) {
      actionError = error instanceof Error ? error.message : 'Could not link game.'
    } finally { saving = false }
  }
</script>

<section class="panel unlinked" id="unlinked-games">
  <div class="section-heading">
    <h2>Games Without a Metadata Source{result ? ` (${result.total})` : ''}</h2>
    <button type="button" disabled={loading || saving} onclick={() => { request = { page: result?.page ?? 1 } }}>Refresh</button>
  </div>
  {#if loading}<p role="status">Loading unlinked games…</p>{/if}
  {#if loadError}<p class="error" role="alert">{loadError}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if result && !result.igdbEnabled}
    <p class="muted">Configure Twitch application credentials on the server to enable IGDB matching.</p>
  {/if}
  {#if result?.items.length}
    <div class="table-wrap">
      <table>
        <thead><tr><th scope="col">Game</th><th scope="col">Platform</th><th scope="col">Source</th><th scope="col">Metadata</th></tr></thead>
        <tbody>
          {#each result.items as game (game.id)}
            <tr>
              <td><a href={gameHref(game)}>{game.name ?? 'Untitled game'}</a></td>
              <td>{game.platformName || '—'}</td>
              <td>{game.librarySource || (game.isPlayniteImport ? 'Playnite' : 'Manual')}</td>
              <td>
                {#if game.appid}
                  Steam sync pending
                {:else if result.igdbEnabled}
                  <button type="button" aria-label={`Find IGDB match for ${game.name ?? 'untitled game'}`}
                    disabled={loading || saving} onclick={() => find(game)}>Find IGDB match</button>
                {:else}
                  Unlinked
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if result.lastPage > 1}
      <div class="actions" aria-label="Unlinked games pages">
        <button type="button" disabled={result.page === 1 || loading || saving}
          onclick={() => { request = { page: (result?.page ?? 1) - 1 } }}>Previous</button>
        <span>Page {result.page} of {result.lastPage}</span>
        <button type="button" disabled={result.page === result.lastPage || loading || saving}
          onclick={() => { request = { page: (result?.page ?? 1) + 1 } }}>Next</button>
      </div>
    {/if}
  {:else if result && !loading}
    <p>No unlinked games.</p>
  {/if}

  {#if selected}
    <div class="match-picker">
      <div class="section-heading">
        <h3>Match {selected.name ?? 'untitled game'}</h3>
        <button type="button" disabled={saving} onclick={close}>Close</button>
      </div>
      <form class="actions" onsubmit={search}>
        <label>IGDB title <input bind:this={searchInput} bind:value={title} required maxlength="200" disabled={saving}></label>
        <button type="submit" disabled={searching || saving}>Search</button>
      </form>
      {#if searching}<p role="status">Searching IGDB…</p>{/if}
      {#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
      {#if matches?.length}
        <ul class="matches">
          {#each matches as match (match.id)}
            <li>
              {#if match.cover}<img src={match.cover} alt="" width="45" height="60" loading="lazy">{/if}
              <div>
                {#if match.slug}
                  <a href={`https://www.igdb.com/games/${encodeURIComponent(match.slug)}`} target="_blank" rel="noreferrer">{match.name}</a>
                {:else}
                  <strong>{match.name}</strong>
                {/if}
                <div class="muted">{[match.year, match.type, match.platforms?.join(', ')].filter(Boolean).join(' · ')}</div>
              </div>
              <button type="button" aria-label={`Link IGDB match ${match.name}`} disabled={saving || loading}
                onclick={() => link(match)}>Link</button>
            </li>
          {/each}
        </ul>
      {:else if matches}
        <p>No IGDB matches. Try another title.</p>
      {/if}
    </div>
  {/if}
</section>

<style>
  .unlinked { grid-column: 1 / -1; }
  .match-picker { margin-top: 1rem; }
  .matches { list-style: none; padding: 0; margin-bottom: 0; }
  .matches li { display: flex; align-items: center; gap: .75rem; padding: .5rem 0; }
  .matches img { object-fit: contain; flex-shrink: 0; }
  .matches button { margin-left: auto; }
</style>
