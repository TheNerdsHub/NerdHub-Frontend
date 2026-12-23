<script lang="ts">
  import { tick } from 'svelte'
  import { invalidateReads } from '#lib/catalog'
  import { gameHref, type PartyPlay } from '#lib/game-service'
  import { gameService, HttpError, type GameDetails } from '#lib/services'

  let { blacklist, onRenamed }: { blacklist: number[]; onRenamed: () => void } = $props()
  let input: HTMLInputElement
  let query = $state('')
  let games = $state<GameDetails[]>([])
  let page = $state(1)
  let more = $state(false)
  let busy = $state(false)
  let notice = $state('')
  let error = $state('')
  let editing = $state<GameDetails | null>(null)
  let renaming = $state<GameDetails | null>(null)
  let titleInput = $state<HTMLInputElement>()
  let title = $state('')
  let mergeTarget = $state<GameDetails | null>(null)
  let minPlayers = $state<number>()
  let maxPlayers = $state<number>()
  let singleCopy = $state(false)
  let modMaxPlayers = $state<number>()
  let modRequiredFor = $state<'' | 'all' | 'host'>('')

  function clear() {
    page = 1
    games = []
    more = false
    editing = null
    renaming = null
    notice = error = ''
  }

  function editPartyPlay(game: GameDetails) {
    renaming = null
    editing = game
    minPlayers = game.partyPlay?.minPlayers ?? 2
    maxPlayers = game.partyPlay?.maxPlayers
    singleCopy = game.partyPlay?.singleCopy ?? false
    modMaxPlayers = game.partyPlay?.mod?.maxPlayers
    modRequiredFor = game.partyPlay?.mod ? (game.partyPlay.mod.allPlayers ? 'all' : 'host') : ''
    notice = error = ''
  }

  async function editTitle(game: GameDetails) {
    editing = null
    renaming = game
    title = game.name ?? ''
    notice = error = ''
    await tick()
    titleInput?.focus()
  }

  async function saveTitle(event: SubmitEvent) {
    event.preventDefault()
    const id = renaming?.id
    const name = title.trim()
    if (busy || !id || !name) return
    busy = true
    notice = error = ''
    try {
      await gameService.renameGame(id, name)
      games = games.map(game => game.id === id ? { ...game, name } : game)
      renaming = null
      invalidateReads('/api/catalog?', '/api/catalog/', '/api/Games/')
      onRenamed()
      notice = `Saved title “${name}”.`
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not save the title.'
    } finally { busy = false }
  }

  async function savePartyPlay(event: SubmitEvent) {
    event.preventDefault()
    if (minPlayers === undefined || maxPlayers === undefined) return
    const partyPlay: PartyPlay = { minPlayers, maxPlayers, singleCopy }
    if (modMaxPlayers !== undefined) {
      if (modRequiredFor === '') return
      partyPlay.mod = { maxPlayers: modMaxPlayers, allPlayers: modRequiredFor === 'all' }
    }
    await updatePartyPlay(partyPlay)
  }

  async function updatePartyPlay(partyPlay: PartyPlay | null) {
    if (busy || !editing?.id) return
    const { id, appid, name } = editing
    busy = true
    notice = error = ''
    try {
      await gameService.setPartyPlay(id, partyPlay)
      games = games.map(game => game.id === id ? { ...game, partyPlay } : game)
      invalidateReads('/api/catalog?', '/api/catalog/', `/api/Games/by-id/${id}`, ...(appid ? [`/api/Games/${appid}`] : []))
      editing = null
      notice = partyPlay ? `Party settings saved for ${name}.` : `Party settings cleared for ${name}.`
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not save party settings.'
    } finally { busy = false }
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

  async function remove(game: GameDetails) {
    const { appid, id } = game
    if (busy || (!appid && !id)) return
    const label = appid ? `${game.name} (App ID ${appid})` : game.name
    const restore = appid ? ' A future Steam sync can restore unblocked games.' : ''
    if (!confirm(`Delete ${label} from NerdHub for everyone? This permanently removes its saved game details, cover, ownership and playtime.${restore}`)) return
    busy = true
    notice = error = ''
    try {
      if (appid) await gameService.deleteGame(appid)
      else if (id) await gameService.deleteManualGame(id)
      notice = `Deleted ${label} from the catalog.`
    } catch (failure) {
      if (!(failure instanceof HttpError && failure.status === 404)) {
        error = failure instanceof Error ? failure.message : 'Could not delete the game.'
        return
      }
      notice = `${label} is no longer in the catalog.`
    } finally { busy = false }
    invalidateReads('/api/catalog?', '/api/catalog/', appid ? `/api/Games/${appid}` : `/api/Games/by-id/${id}`)
    games = games.filter(entry => appid ? entry.appid !== appid : entry.id !== id)
  }

  function gameLabel(game: GameDetails) {
    const edition = [game.platformName, game.librarySource, game.appid ? `App ID ${game.appid}` : '']
      .filter(Boolean).join(' · ')
    return edition ? `${game.name} (${edition})` : game.name
  }

  async function mergeIntoTarget(source: GameDetails) {
    const target = mergeTarget
    if (busy || !target?.id || !source.id || source.id === target.id) return
    if (!confirm(`Merge ${gameLabel(source)} into ${gameLabel(target)}? The catalog will use the title you’re keeping and combine ownership and playtime by user.`)) return
    busy = true
    notice = error = ''
    try {
      await gameService.mergeGames(source.id, target.id)
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not merge the games.'
      return
    } finally { busy = false }
    mergeTarget = null
    invalidateReads('/api/catalog?', '/api/catalog/', '/api/Games/')
    await search(page)
    notice = `Merged ${source.name} into ${target.name}.`
  }
</script>

<section class="panel manage">
  <h2>Manage Games</h2>
  <p class="muted">To merge editions, pick the game to keep, then search for the game to merge into it. To keep a deleted Steam game out of future syncs, blacklist its App ID first.</p>
  <form class="actions" onsubmit={event => { event.preventDefault(); void search(1) }}>
    <input type="search" aria-label="Game name or App ID" placeholder="Game name or App ID" bind:this={input}
      bind:value={query} oninput={clear} disabled={busy}>
    <button disabled={busy || !query.trim()}>Search catalog</button>
  </form>
  {#if mergeTarget}
    <div class="actions">
      <p>Keeping <strong>{gameLabel(mergeTarget)}</strong></p>
      <button type="button" disabled={busy} onclick={() => { mergeTarget = null }}>Cancel merge</button>
    </div>
  {/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if games.length}
    <ul>
      {#each games as game}
        {@const href = gameHref(game)}
        {#if href}
          <li>
            <a {href}>{game.name || 'Untitled game'}</a>
            {#if game.appid}
              <span>App ID {game.appid}</span>
              {#if blacklist.includes(game.appid)}<strong>Blacklisted</strong>{/if}
            {/if}
            {#if game.platformName}<span>{game.platformName}</span>{/if}
            {#if game.librarySource}<span>{game.librarySource}</span>{/if}
            {#if game.editionCount}<span>{game.editionCount + 1} merged entries</span>{/if}
            {#if game.partyPlay}
              <span>{game.partyPlay.minPlayers}–{game.partyPlay.maxPlayers} players</span>
              {#if game.partyPlay.mod}<span>Up to {game.partyPlay.mod.maxPlayers} with a mod</span>{/if}
            {/if}
            {#if game.id}
              {#if !mergeTarget}
                <button type="button" disabled={busy} aria-label={`Edit title for ${gameLabel(game)}`}
                  onclick={() => editTitle(game)}>Edit title</button>
              {/if}
              <button type="button" disabled={busy} onclick={() => editPartyPlay(game)}>Party settings</button>
              {#if !mergeTarget}
                <button type="button" disabled={busy} aria-label={`Keep ${gameLabel(game)} as the merged title`}
                  onclick={() => { mergeTarget = game; editing = renaming = null; notice = error = '' }}>Keep for merge</button>
              {:else if game.id !== mergeTarget.id}
                <button type="button" disabled={busy} aria-label={`Merge ${gameLabel(game)} into ${gameLabel(mergeTarget)}`}
                  onclick={() => mergeIntoTarget(game)}>Merge into selected game</button>
              {/if}
            {/if}
            {#if !game.editionCount && !mergeTarget}
              <button class="danger" aria-label={`Delete game ${game.name || ''}${game.appid ? ` (App ID ${game.appid})` : ''}`} disabled={busy} onclick={() => remove(game)}>Delete game</button>
            {/if}
          </li>
        {/if}
      {/each}
    </ul>
  {/if}
  {#if renaming}
    <form class="control-stack" onsubmit={saveTitle}>
      <fieldset class="control-stack" disabled={busy}>
        <legend>Edit title for {renaming.name || 'untitled game'}</legend>
        <label>Game title <input required maxlength="200" bind:this={titleInput} bind:value={title}></label>
        <div class="actions">
          <button type="submit" disabled={!title.trim()}>Save title</button>
          <button type="button" onclick={() => { renaming = null }}>Cancel</button>
        </div>
      </fieldset>
    </form>
  {/if}
  {#if editing}
    <form class="control-stack" onsubmit={savePartyPlay}>
      <fieldset class="control-stack" disabled={busy}>
        <legend>Party settings for {editing.name}</legend>
        <label>Minimum players <input type="number" min="2" max="2147483647" step="1" required bind:value={minPlayers}></label>
        <label>Maximum players without mods <input type="number" min={minPlayers ?? 2} max="2147483647" step="1" required bind:value={maxPlayers}></label>
        <label><input type="checkbox" bind:checked={singleCopy}> One owner can host the whole group</label>
        <label>Maximum players with a mod (optional)
          <input type="number" min={(maxPlayers ?? 2) + 1} max="2147483647" step="1" bind:value={modMaxPlayers}>
        </label>
        {#if modMaxPlayers !== undefined}
          <label>Who needs the mod?
            <select required bind:value={modRequiredFor}>
              <option value="">Choose who needs the mod</option>
              <option value="host">Host only</option>
              <option value="all">All players</option>
            </select>
          </label>
        {/if}
        <div class="actions">
          <button type="submit">Save party settings</button>
          {#if editing.partyPlay}
            <button type="button" onclick={() => void updatePartyPlay(null)}>Clear settings</button>
          {/if}
          <button type="button" onclick={() => { editing = null }}>Cancel</button>
        </div>
      </fieldset>
    </form>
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
  li .danger { margin-left: auto; }
</style>
