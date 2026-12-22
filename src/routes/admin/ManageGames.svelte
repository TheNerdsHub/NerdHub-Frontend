<script lang="ts">
  import { invalidateReads } from '#lib/catalog'
  import { gameService, HttpError, type GameDetails } from '#lib/services'

  let { blacklist }: { blacklist: number[] } = $props()
  let input: HTMLInputElement
  let query = $state('')
  let games = $state<GameDetails[]>([])
  let page = $state(1)
  let more = $state(false)
  let busy = $state(false)
  let notice = $state('')
  let error = $state('')

  function clear() {
    page = 1
    games = []
    more = false
    notice = error = ''
  }

  export function find(id: number) {
    if (busy) return
    query = String(id)
    input.scrollIntoView({ block: 'center' })
    input.focus({ preventScroll: true })
    void search(1)
  }

  async function search(next: number) {
    if (!query.trim() || busy) return
    clear()
    busy = true
    try {
      const result = await gameService.searchCatalog(query.trim(), next)
      games = result.items
      page = next
      more = result.hasMore
      if (!games.length) notice = /^\d+$/.test(query.trim()) ? `App ID ${query.trim()} isn’t in the catalog.` : 'No matching games.'
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not search the catalog.'
    } finally { busy = false }
  }

  async function remove(id: number, name: string) {
    if (busy || !confirm(`Delete ${name} (App ID ${id}) from NerdHub for everyone? This permanently removes its saved game details, ownership and playtime. Steam accounts are unaffected. The blacklist stays unchanged. A future sync can restore unblocked games.`)) return
    busy = true
    notice = error = ''
    try {
      await gameService.deleteGame(id)
      notice = `Deleted ${name} (App ID ${id}) from the catalog.`
    } catch (failure) {
      if (!(failure instanceof HttpError && failure.status === 404)) {
        error = failure instanceof Error ? failure.message : 'Could not delete the game.'
        return
      }
      notice = `App ID ${id} is no longer in the catalog.`
    } finally { busy = false }
    invalidateReads('/api/catalog?', '/api/catalog/', `/api/Games/${id}`)
    games = games.filter(game => game.appid !== id)
  }
</script>

<section class="panel manage">
  <h2>Manage Games</h2>
  <p class="muted">Delete a game from the shared catalog. Blacklist its App ID first to keep future syncs from adding it back.</p>
  <form class="actions" onsubmit={event => { event.preventDefault(); void search(1) }}>
    <input type="search" aria-label="Game name or App ID" placeholder="Game name or App ID" bind:this={input}
      bind:value={query} oninput={clear} disabled={busy}>
    <button disabled={busy || !query.trim()}>Search catalog</button>
  </form>
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if games.length}
    <ul>
      {#each games as game}
        {@const id = game.appid}
        {#if id}
          <li>
            <a href={`/games/${id}`}>{game.name || 'Untitled game'}</a>
            <span>App ID {id}</span>
            {#if blacklist.includes(id)}<strong>Blacklisted</strong>{/if}
            <button class="danger" aria-label={`Delete game ${game.name || ""} (App ID ${id})`} disabled={busy} onclick={() => remove(id, game.name || 'Untitled game')}>Delete game</button>
          </li>
        {/if}
      {/each}
    </ul>
  {/if}
  {#if more || page > 1}
    <div class="actions">
      <button disabled={busy || page === 1} onclick={() => search(page - 1)}>Previous</button>
      Page {page}
      <button disabled={busy || !more} onclick={() => search(page + 1)}>Next</button>
    </div>
  {/if}
</section>

<style>
  .manage { grid-column: 1 / -1; }
  input { max-width: 24rem; }
  ul { list-style: none; padding: .25rem; max-height: 21rem; overflow: auto; }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; padding: .55rem .25rem; }
  li + li { border-top: 1px solid color-mix(in srgb, currentColor 16%, transparent); }
  li button { margin-left: auto; }
</style>
