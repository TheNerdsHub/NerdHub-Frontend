<script lang="ts">
  import { rememberGameList } from '#lib/game-return'
  import PartyEditor from './PartyEditor.svelte'
  import MergePreview from './MergePreview.svelte'
  import { navigating } from '$app/state'
  import { onMount, tick } from 'svelte'
  import { catalogChanged, gameHref } from '#lib/catalog'
  import { editionLabel, type PartyPlay, type CatalogCard } from '#lib/game-service'
  import { platforms } from '#lib/platforms'
  import { gameService, HttpError, type GameDetails } from '#lib/services'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { initialId, onRenamed }: { initialId: number; onRenamed: () => void } = $props()
  let blacklist = $state<number[]>([])
  let blacklistFailed = $state(false)
  let input: HTMLInputElement
  let list = $state<HTMLUListElement>()
  let query = $state('')
  let games = $state<CatalogCard[]>([])
  let page = $state(1)
  let more = $state(false)
  let busy = $state(false)
  let notice = $state('')
  let error = $state('')
  let conflict = $state(false)
  let editing = $state<GameDetails | null>(null)
  let renaming = $state<CatalogCard | null>(null)
  let titleInput = $state<HTMLInputElement>()
  let title = $state('')
  let mergeTarget = $state<CatalogCard | null>(null)
  let preview: MergePreview

  const restorePosition = rememberGameList('manage-games', () => ({ query, page, offset: list?.scrollTop ?? 0 }), async state => {
    query = state.query
    await search(state.page)
    await tick()
    if (list && page === state.page) list.scrollTop = state.offset
    await restorePosition(input)
  })

  onMount(() => {
    // On Back the snapshot rechecks access, then restores the user's latest
    // search. Starting the original deep-link query would race both steps.
    if (navigating.type === 'popstate' && navigating.from?.route.id === '/games/[gameId]') return
    if (Number.isInteger(initialId) && initialId > 0) find(initialId)
  })

  function clear() {
    page = 1
    conflict = false
    games = []
    more = false
    editing = null
    renaming = null
    notice = error = ''
  }

  async function editPartyPlay(game: CatalogCard) {
    if (!game.id || busy) return
    renaming = null
    notice = error = ''
    busy = true
    try {
      editing = await gameService.getById(game.id)
      if (game.matchedAppId) editing.matchedAppId = game.matchedAppId
      await tick()
      document.getElementById('party-settings')?.scrollIntoView({ block: 'start', behavior: 'instant' })
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not load this game.'
    } finally { busy = false }
  }

  async function editTitle(game: CatalogCard) {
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
    if (busy || !renaming || !id || !name) return
    busy = true
    notice = error = ''
    try {
      await gameService.renameGame(id, name, renaming.editRevision)
      games = games.map(game => game.id === id ? { ...game, name, editRevision: game.editRevision + 1 } : game)
      renaming = null
      catalogChanged()
      onRenamed()
      notice = `Saved title “${name}”.`
    } catch (failure) {
      conflict = failure instanceof HttpError && failure.status === 409
      error = failure instanceof Error ? failure.message : 'Could not save the title.'
    } finally { busy = false }
  }

  async function updatePartyPlay(partyPlay: PartyPlay | null, id: string, editRevision: number) {
    if (busy || !editing?.id) return
    const edition = editing.editions?.find(item => item.id === id)
    const name = edition ? editionLabel(edition, $platforms.entries, true) : editing.name
    busy = true
    notice = error = ''
    try {
      await gameService.setPartyPlay(id, partyPlay, editRevision, editing.id)
      games = games.map(game => {
        if (game.id !== editing?.id) return game
        const selected = game.matchedAppId ? game.matchedAppId === edition?.appid : game.id === id
        return {
          ...game,
          ...(selected && { partyPlay }),
          ...(game.id === id && { editRevision: editRevision + 1 }),
        }
      })
      catalogChanged()
      editing = null
      notice = partyPlay ? `Party settings saved for ${name}.` : `Party settings cleared for ${name}.`
    } catch (failure) {
      conflict = failure instanceof HttpError && failure.status === 409
      error = failure instanceof Error ? failure.message : 'Could not save party settings.'
    } finally { busy = false }
  }

  function find(id: number) {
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
      let [result, blocked] = await Promise.all([
        gameService.searchCatalog(query.trim(), next), gameService.getBlacklist().catch(() => null),
      ])
      blacklist = blocked ?? []
      blacklistFailed = blocked === null
      // A rename or merge can remove the entire last page. Search once from
      // the start instead of claiming that the query has no matches.
      if (next > 1 && !result.items.length) {
        next = 1
        result = await gameService.searchCatalog(query.trim(), next)
        if (result.items.length) notice = 'Results changed. Showing the first page.'
      }
      games = result.items
      page = next
      more = result.hasMore
      if (!games.length) notice = /^\d+$/.test(query.trim()) ? `App ID ${query.trim()} isn’t in the catalog.` : 'No matching games.'
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not search the catalog.'
    } finally { busy = false }
  }

  async function remove(game: CatalogCard) {
    const { appid, id } = game
    if (busy || (!appid && !id)) return
    const label = appid ? `${game.name} (App ID ${appid})` : game.name
    const restore = appid ? ' A future Steam sync can restore unblocked games.' : ''
    if (!await confirmDialog.ask(
      `Delete ${label} from NerdHub for everyone?`,
      `This permanently removes its saved game details, cover, ownership and playtime.${restore}`
    )) return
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
    catalogChanged()
    games = games.filter(entry => appid ? entry.appid !== appid : entry.id !== id)
  }

  function gameLabel(game: CatalogCard) {
    const edition = [game.platformName, game.librarySource, game.appid ? `App ID ${game.appid}` : '']
      .filter(Boolean).join(' · ')
    return edition ? `${game.name} (${edition})` : game.name
  }

  async function mergeIntoTarget(source: CatalogCard) {
    const target = mergeTarget
    if (busy || !target?.id || !source.id || source.id === target.id) return
    busy = true
    notice = error = ''
    try {
      const revision = await preview.review([{ sourceId: source.id, targetId: target.id }])
      if (revision == null) return
      await gameService.mergeGames(source.id, target.id, revision)
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not merge the games.'
      return
    } finally { busy = false }
    mergeTarget = null
    catalogChanged()
    await search(page)
    notice = `Merged ${source.name} into ${target.name}.`
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

<MergePreview bind:this={preview} />
<section class="panel manage">
  <h2>Manage Games</h2>
  {#if blacklistFailed}<p class="error" role="alert">Blacklist status unavailable. Search again to retry.</p>{/if}
  <p class="muted">To merge editions, pick the game to keep, then search for the game to merge into it. To keep a deleted Steam game out of future syncs, blacklist its App ID first.</p>
  <form class="actions" onsubmit={event => { event.preventDefault(); void search(1) }}>
    <input type="search" aria-label="Game Name or App ID" placeholder="Game Name or App ID" bind:this={input}
      bind:value={query} oninput={clear} disabled={busy}>
    <button disabled={busy || !query.trim()}>Search Catalog</button>
  </form>
  {#if mergeTarget}
    <div class="actions">
      <p>Keeping <strong>{gameLabel(mergeTarget)}</strong></p>
      <button type="button" disabled={busy} onclick={() => { mergeTarget = null }}>Cancel Merge</button>
    </div>
  {/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if conflict && error}
    <button disabled={busy} onclick={() => search(page)}>Discard Changes and Reload Results</button>
  {/if}
  {#if games.length}
    <ul bind:this={list}>
      {#each games as game}
        {@const href = gameHref(game)}
        {#if href}
          <li>
            <a {href}>{game.name || 'Untitled Game'}</a>
            {#if game.appid}
              <span>App ID {game.appid}</span>
              {#if blacklist.includes(game.appid)}<strong>Blacklisted</strong>{/if}
            {/if}
            {#if game.platformName}<span>{game.platformName}</span>{/if}
            {#if game.librarySource}<span>{game.librarySource}</span>{/if}
            {#if game.editionCount}<span>{game.editionCount + 1} merged entries</span>{/if}
            {#if game.partyPlay}
              {#if game.partyPlay.solo}<span>Solo</span>
              {:else if game.partyPlay.minPlayers}<span>{game.partyPlay.minPlayers}–{game.partyPlay.maxPlayers} players</span>{/if}
              {#if game.partyPlay.mod}<span>{game.partyPlay.mod.name || 'Mod'} · up to {game.partyPlay.mod.maxPlayers} players</span>{/if}
            {/if}
            {#if game.id}
              {#if !mergeTarget}
                <button type="button" disabled={busy} aria-label={`Edit Title for ${gameLabel(game)}`}
                  onclick={() => editTitle(game)}>Edit Title</button>
              {/if}
              <button type="button" disabled={busy} onclick={() => editPartyPlay(game)}>Party Settings</button>
              {#if !mergeTarget}
                <button type="button" disabled={busy} aria-label={`Keep ${gameLabel(game)} as the Merged Title`}
                  onclick={() => { mergeTarget = game; editing = renaming = null; notice = error = '' }}>Keep for Merge</button>
              {:else if game.id !== mergeTarget.id}
                <button type="button" disabled={busy} aria-label={`Merge ${gameLabel(game)} into ${gameLabel(mergeTarget)}`}
                  onclick={() => mergeIntoTarget(game)}>Merge Into Selected Game</button>
              {/if}
            {/if}
            {#if !game.editionCount && !mergeTarget}
              <button class="danger" aria-label={`Delete Game ${game.name || ''}${game.appid ? ` (App ID ${game.appid})` : ''}`} disabled={busy} onclick={() => remove(game)}>Delete Game</button>
            {/if}
          </li>
        {/if}
      {/each}
    </ul>
  {/if}
  {#if renaming}
    <form class="control-stack" onsubmit={saveTitle}>
      <fieldset class="control-stack" disabled={busy} aria-label={`Edit Title for ${renaming.name || 'Untitled Game'}`}>
        <legend>Edit Title</legend>
        <span class="muted">Current title · {renaming.name || 'Untitled Game'}</span>
        <label>Game Title <input required maxlength="200" bind:this={titleInput} bind:value={title}></label>
        <div class="actions">
          <button type="submit" disabled={!title.trim()}>Save Title</button>
          <button type="button" onclick={() => { renaming = null }}>Cancel</button>
        </div>
      </fieldset>
    </form>
  {/if}
  {#if editing}
    <div id="party-settings">
      {#key editing.id}
        <PartyEditor game={editing} {busy} save={updatePartyPlay} cancel={() => { editing = null }} />
      {/key}
    </div>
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
