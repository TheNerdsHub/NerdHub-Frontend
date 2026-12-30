<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { afterNavigate, goto } from '$app/navigation'
  import { page as route } from '$app/state'
  import { catalogChanged, gameHref } from '#lib/catalog'
  import { steamIgdbQueue, steamIgdbReview, steamIgdbStatus } from '#lib/jobs'
  import JobRunner from '#lib/ui/JobRunner.svelte'
  import { gameService, type IgdbMatch, type MetadataQueue, type SteamMatch, type UnlinkedGame, type UnlinkedGamePage } from '#lib/game-service'
  import SyncFailures from './SyncFailures.svelte'
  import SteamIgdbMatch from './SteamIgdbMatch.svelte'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { refresh, onChanged, onBlacklisted, onSteamBlacklisted }: {
    refresh: number
    onChanged: () => void
    onBlacklisted?: () => void
    onSteamBlacklisted?: () => void
  } = $props()

  function steamQueuePage() {
    if (route.url.searchParams.get('queue') !== 'steam-igdb') return null
    const page = Number(route.url.searchParams.get('page'))
    return Number.isInteger(page) && page > 0 && page <= 2147483647 ? page : 1
  }

  const initialPage = untrack(steamQueuePage)
  let queue = $state<MetadataQueue>(initialPage ? 'steam-igdb' : 'all')
  let ignoreSort = $state('newest')
  const ignoredAtFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  let request = $state<{ page: number; reviewFrom?: number }>({ page: initialPage ?? 1 })
  let result = $state<UnlinkedGamePage>()
  let selected = $state<UnlinkedGame>()
  const steamIds = new SvelteSet<number>()
  let selecting = $state(false)
  let searchInput = $state<HTMLInputElement>()
  let reviewHeading = $state<HTMLHeadingElement>()
  let title = $state('')
  let igdbId = $state('')
  let igdbMatches = $state<IgdbMatch[] | null>(null)
  let steamMatches = $state<SteamMatch[] | null>(null)
  let searchRequest: AbortController | undefined
  let loading = $state(true)
  let searching = $state(false)
  let saving = $state(false)
  let loadError = $state('')
  let selectionError = $state('')
  let actionError = $state('')
  let notice = $state('')
  const steamReview = $derived(queue === 'igdb')
  const steamIgnored = $derived(queue === 'ignored')
  const steamIgdb = $derived(queue === 'steam-igdb')

  // The Metadata Review sidebar and browser history can change the URL without remounting this tool.
  afterNavigate(() => {
    const page = steamQueuePage()
    if (page !== (steamIgdb ? request.page : null)) setQueue(page ? 'steam-igdb' : 'all', page ?? 1)
  })

  $effect(() => {
    const controller = new AbortController()
    void refresh
    void load(request, queue, steamIgnored ? ignoreSort : 'name', controller.signal)
    return () => controller.abort()
  })
  $effect(() => () => searchRequest?.abort())

  async function load(next: typeof request, view: MetadataQueue, sort: string, signal: AbortSignal) {
    loading = true
    loadError = ''
    try {
      const data = await gameService.getUnlinkedGames(next.page, view, sort, signal)
      if (signal.aborted) return
      result = data
      if (next.reviewFrom !== undefined) {
        const game = data.page === next.page
          ? data.items.slice(next.reviewFrom).find(game => !game.appid)
          : undefined
        if (game) void find(game)
        else if (data.page < data.lastPage) request = { page: data.page + 1, reviewFrom: 0 }
        else notice = [notice, 'End of review queue.'].filter(Boolean).join(' ')
        // Subsequent background reloads must leave the current review in place.
        if (request === next) delete next.reviewFrom
      } else if (selected && !data.items.some(game => game.id === selected?.id && !game.appid)) {
        close()
      }
    } catch (error) {
      if (!signal.aborted) loadError = error instanceof Error ? error.message : 'Could not load the review queue.'
    } finally {
      if (!signal.aborted) loading = false
    }
  }

  function close() {
    searchRequest?.abort()
    selected = undefined
    searching = false
    igdbMatches = steamMatches = null
    actionError = ''
  }

  function setQueue(view: MetadataQueue, page: number, reviewFrom?: number) {
    close()
    notice = ''
    queue = view
    result = undefined
    request = { page, reviewFrom }
  }

  function switchQueue(view: MetadataQueue, reviewFrom?: number) {
    if (steamIgdb || view === 'steam-igdb') {
      const target = view === 'steam-igdb' ? steamIgdbQueue : '/admin?section=games&tool=matches'
      void goto(target, { replace: true, reset: false })
    }
    setQueue(view, 1, reviewFrom)
  }

  function goToPage(page: number) {
    close()
    request = { page }
    // Preserve the queue and page when an admin returns from an edition's editor.
    if (steamIgdb) void goto(steamIgdbQueue + (page > 1 ? '&page=' + page : ''), {
      replace: true, reset: false,
    })
  }

  async function selectAllSteam() {
    selecting = true
    selectionError = ''
    try {
      const ids = await gameService.getPendingSteamIds()
      steamIds.clear()
      for (const id of ids) steamIds.add(id)
      if (!ids.length) selectionError = 'No Steam apps are pending.'
    } catch (error) {
      selectionError = error instanceof Error ? error.message : 'Could not select the pending Steam apps.'
    } finally { selecting = false }
  }

  async function startSteamRefresh() {
    const operation = await gameService.refreshPendingSteam([...steamIds])
    steamIds.clear()
    return operation
  }

  async function find(game: UnlinkedGame) {
    close()
    selected = game
    title = game.name ?? ''
    igdbId = ''
    if (steamReview || result?.igdbEnabled) void search()
    await tick()
    if (searchInput) searchInput.focus()
    else reviewHeading?.focus()
  }

  function skip() {
    if (!selected || !result) return
    const index = result.items.findIndex(game => game.id === selected?.id)
    const following = result.items.slice(index + 1).find(game => !game.appid)
    if (following) void find(following)
    else {
      close()
      if (result.page < result.lastPage) request = { page: result.page + 1, reviewFrom: 0 }
      else notice = 'End of review queue.'
    }
  }

  async function search(event?: SubmitEvent) {
    event?.preventDefault()
    const query = title.trim()
    const lookupId = igdbId.trim()
    if (!query && !lookupId && !steamReview) return
    searchRequest?.abort()
    const controller = new AbortController()
    searchRequest = controller
    igdbMatches = steamMatches = null
    actionError = ''
    searching = true
    const game = selected
    if (!game) return
    try {
      if (steamReview) {
        const data = await gameService.searchSteamMatch(game.id, query, controller.signal)
        if (!controller.signal.aborted) steamMatches = data
      } else {
        const data = lookupId
          ? await gameService.lookupIgdb(lookupId, controller.signal)
          : await gameService.searchIgdb(query, controller.signal)
        if (!controller.signal.aborted) igdbMatches = data
      }
    } catch (error) {
      if (!controller.signal.aborted) actionError = error instanceof Error ? error.message : 'Could not search for matches.'
    } finally {
      if (!controller.signal.aborted) searching = false
    }
  }

  async function save(game: UnlinkedGame, action: () => Promise<void>, message: string, removed = false) {
    if (saving) return
    const page = result?.page ?? 1
    const reviewFrom = Math.max(0, result?.items.findIndex(item => item.id === game.id) ?? 0)
    saving = true
    actionError = ''
    notice = ''
    try {
      await action()
      catalogChanged()
      close()
      notice = message
      request = steamIgnored ? { page } : { page, reviewFrom }
      onChanged()
      if (removed) onBlacklisted?.()
    } catch (error) {
      actionError = error instanceof Error ? error.message : 'Could not save the review decision.'
    } finally { saving = false }
  }

  function linkIgdb(game: UnlinkedGame, match: IgdbMatch) {
    return save(game, () => gameService.linkIgdb(game.id, match.id), `Linked ${game.name ?? 'game'} to ${match.name} on IGDB.`)
  }

  async function linkSteam(game: UnlinkedGame, match: SteamMatch) {
    if (match.inCatalog && !await confirmDialog.ask(
      `Merge “${game.name ?? 'Untitled Game'}” into the existing Steam entry “${match.name}”?`,
      'Both entries’ ownership and playtime will be included.'
    )) return
    return save(game, () => gameService.linkSteamMatch(game.id, match.appId, match.inCatalog),
      match.inCatalog ? `Merged into the Steam entry for ${match.name}.` : `Linked Steam details for ${match.name}.`)
  }

  function ignoreSteam(game: UnlinkedGame) {
    return save(game, () => gameService.ignoreSteamMatch(game.id), `Removed ${game.name ?? 'this game'} from Steam match review.`)
  }

  function restoreSteam(game: UnlinkedGame) {
    return save(game, () => gameService.restoreSteamMatch(game.id), `Removed ${game.name ?? 'this game'} from the Steam ignore list.`)
  }

  async function remove(game: UnlinkedGame) {
    const name = game.name ?? 'Untitled Game'
    if (!await confirmDialog.ask(
      `Blacklist and permanently delete “${name}”?`,
      'Its catalog entry and recorded playtime will be deleted. The blacklist will block it from being added again.'
    )) return
    return save(game, () => gameService.blacklistAndDelete(game.id), `Blacklisted and deleted ${name}.`, true)
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

<section class="panel unlinked control-stack" id="unlinked-games" aria-labelledby="metadata-heading">
  <div class="section-heading">
    <h2 id="metadata-heading">{steamReview ? 'Find Steam Matches for IGDB Games' :
      steamIgdb ? 'Steam Games to Review on IGDB' :
      steamIgnored ? 'Steam Match Ignore List' : 'Games Without a Metadata Source'}{result ? ` (${result.total})` : ''}</h2>
    <button type="button" disabled={loading || saving} onclick={() => { request = { page: result?.page ?? 1 } }}>Refresh</button>
  </div>

  <div class="actions">
    <button type="button" aria-pressed={queue === 'all'} disabled={saving} onclick={() => switchQueue('all')}>All Unlinked Games</button>
    <button type="button" aria-pressed={queue === 'match'} disabled={saving}
      onclick={() => switchQueue('match', 0)}>Review IGDB Matches</button>
    <button type="button" aria-pressed={steamIgdb} disabled={saving}
      onclick={() => switchQueue('steam-igdb')}>Review Steam Games for IGDB</button>
    <button type="button" aria-pressed={steamReview} disabled={saving}
      onclick={() => switchQueue('igdb', 0)}>Review Steam Matches</button>
    <button type="button" aria-pressed={steamIgnored} disabled={saving}
      onclick={() => switchQueue('ignored')}>Steam Ignore List</button>
  </div>

  {#if steamIgdb}
    <SteamIgdbMatch inQueue igdbEnabled={result?.igdbEnabled} busy={loading} {onChanged} />
  {/if}
  {#if steamReview || steamIgnored}
    <p class="muted">A scan ignores games that return zero Steam results. Restored games stay available for manual review.</p>
  {/if}
  <div hidden={!steamReview}>
    <JobRunner title="Steam match scan" label="Scan for Steam Matches" start={gameService.scanSteamMatches}
      onComplete={onChanged} />
  </div>
  {#if steamIgnored}
    <label>Sort Ignored Games
      <select value={ignoreSort} disabled={saving} onchange={event => {
        ignoreSort = event.currentTarget.value
        request = { page: 1 }
      }}>
        <option value="newest">Newest First</option>
        <option value="oldest">Oldest First</option>
        <option value="name">Name A–Z</option>
        <option value="name-desc">Name Z–A</option>
      </select>
    </label>
  {/if}

  {#if loading}<p role="status">Loading games…</p>{/if}
  {#if loadError}<p class="error" role="alert">{loadError}</p>{/if}
  {#if actionError && !selected}<p class="error" role="alert">{actionError}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if result && !result.igdbEnabled && !steamReview && !steamIgnored && !steamIgdb}
    <p class="muted">Configure Twitch application credentials on the server to enable IGDB matching.</p>
  {/if}

  {#if selected}
    {@const game = selected}
    <div class="match-picker">
      <div class="section-heading">
        <h3 tabindex="-1" bind:this={reviewHeading}>Match {game.name ?? 'Untitled Game'}</h3>
        <div class="actions">
          <button type="button" disabled={saving || loading} onclick={skip}>Skip to Next Game</button>
          <button type="button" disabled={saving} onclick={close}>Close</button>
        </div>
      </div>
      {#if steamReview || result?.igdbEnabled}
        <form class="actions" onsubmit={search}>
          <label>{steamReview ? 'Steam Title' : 'IGDB Title'}
            <input bind:this={searchInput} bind:value={title} required={steamReview || !igdbId.trim()} maxlength="200" disabled={saving}>
          </label>
          {#if !steamReview}
            <label>IGDB ID (Optional)
              <input type="text" inputmode="numeric" pattern="[0-9]+" maxlength="19" bind:value={igdbId} disabled={saving}>
            </label>
          {/if}
          <button type="submit" disabled={searching || saving}>Search</button>
        </form>
      {/if}
      {#if searching}<p role="status">Searching {steamReview ? 'Steam' : 'IGDB'}…</p>{/if}
      {#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
      {#if steamMatches?.length}
        <ul class="matches">
          {#each steamMatches as match (match.appId)}
            <li>
              <div>
                <a href={`https://store.steampowered.com/app/${match.appId}`} target="_blank" rel="noreferrer">{match.name}</a>
                <div class="muted">{[
                  `App ${match.appId}`, match.similarity === 2 ? 'Exact Title' : match.similarity === 1 ? 'Similar Title' : '',
                  match.inCatalog ? 'In NerdHub' : '',
                ].filter(Boolean).join(' · ')}</div>
              </div>
              <button type="button" aria-label={`${match.inCatalog ? 'Merge with' : 'Link Steam Match'} ${match.name}`}
                disabled={saving || loading} onclick={() => linkSteam(game, match)}>{match.inCatalog ? 'Merge' : 'Link Steam'}</button>
            </li>
          {/each}
        </ul>
      {:else if steamMatches}
        <p>No Steam matches. Try another title.</p>
      {/if}
      {#if igdbMatches?.length}
        <ul class="matches">
          {#each igdbMatches as match (match.id)}
            <li>
              {#if match.cover}<img src={match.cover} alt="" width="45" height="60" loading="lazy">{/if}
              <div>
                {#if match.slug}
                  <a href={`https://www.igdb.com/games/${encodeURIComponent(match.slug)}`} target="_blank" rel="noreferrer">{match.name}</a>
                {:else}
                  <strong>{match.name}</strong>
                {/if}
                <div class="muted">{[`IGDB ID ${match.id}`, match.type, match.year, match.platforms?.join(', ')].filter(Boolean).join(' · ')}</div>
              </div>
              <button type="button" aria-label={`Link IGDB Match ${match.name}`} disabled={saving || loading}
                onclick={() => linkIgdb(game, match)}>Link IGDB</button>
            </li>
          {/each}
        </ul>
      {:else if igdbMatches}
        <p>No IGDB matches. Try another title or ID, or skip this game.</p>
      {/if}
      {#if steamReview}
        <button type="button" class="danger" disabled={saving || loading}
          onclick={() => ignoreSteam(game)}>Ignore</button>
      {:else if game.canBlacklist}
        <button type="button" class="danger" disabled={saving || loading || searching}
          onclick={() => remove(game)}>Blacklist and Delete</button>
      {/if}
    </div>
  {/if}

  <div class="control-stack" hidden={queue !== 'all'}>
    <div class="actions">
      <button type="button" disabled={selecting || saving} onclick={selectAllSteam}>
        {selecting ? 'Selecting Pending Apps…' : 'Select All Steam Pending'}
      </button>
      {#if steamIds.size}
        <span role="status">{steamIds.size} selected</span>
        <button type="button" disabled={selecting} onclick={() => steamIds.clear()}>Clear Selection</button>
      {/if}
    </div>
    {#if selectionError}<p class="error" role="alert">{selectionError}</p>{/if}
    <JobRunner title="Pending Steam metadata" label="Refresh Selected Steam Metadata" start={startSteamRefresh}
      disabled={!steamIds.size || selecting} onComplete={onChanged}>
      {#snippet resultActions(operationId, result)}
        <SyncFailures {operationId} {result} kind="metadata" onAdded={onSteamBlacklisted ?? onChanged} />
      {/snippet}
    </JobRunner>
  </div>

  {#if result?.items.length && steamIgdb}
    {#if result.igdbEnabled}
      <p class="muted">Choose a title to review the suggested matches or search by IGDB ID in the game editor.</p>
    {/if}
    <div class="responsive-table">
      <table aria-label="Steam games waiting for IGDB">
        <thead><tr><th scope="col">Game</th><th scope="col">Steam App ID</th><th scope="col">IGDB Match</th></tr></thead>
        <tbody>
          {#each result.items as game (game.id)}
            <tr>
              <td data-label="Game"><a href={steamIgdbReview(game.id)}>{game.name || 'Untitled Game'}</a></td>
              <td data-label="Steam App ID">{game.appid}</td>
              <td data-label="IGDB Match">
                {steamIgdbStatus(game.steamIgdbStatus)}
                {#if game.steamIgdbCandidates?.length}
                  <div class="muted">IGDB {game.steamIgdbCandidates.join(', ')}</div>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if result?.items.length}
    <div class="table-wrap">
      <table>
        <thead><tr><th scope="col">Game</th><th scope="col">Platform</th><th scope="col">Source</th>
          {#if steamIgnored}<th scope="col">Date Ignored</th>{/if}
          <th scope="col">{steamIgnored ? 'Actions' : 'Metadata'}</th></tr></thead>
        <tbody>
          {#each result.items as game (game.id)}
            <tr>
              <td><a href={gameHref(game)}>{game.name ?? 'Untitled Game'}</a></td>
              <td>{game.platformName || '—'}</td>
              <td>{game.librarySource || (game.isPlayniteImport ? 'Playnite' : 'Manual')}</td>
              {#if steamIgnored}
                <td>{game.steamMatchIgnoredAt ? ignoredAtFormat.format(new Date(game.steamMatchIgnoredAt)) : 'Unknown'}</td>
              {/if}
              <td>
                {#if steamIgnored}
                  <button type="button" aria-label={`Remove ${game.name ?? 'Untitled Game'} from Steam Ignore List`}
                    disabled={loading || saving} onclick={() => restoreSteam(game)}>Remove from Ignore List</button>
                {:else if game.appid}
                  {@const id = game.appid}
                  <label><input type="checkbox" aria-label={`Select Pending Steam App ${id}`}
                    checked={steamIds.has(id)} disabled={loading || selecting}
                    onchange={event => { if (event.currentTarget.checked) steamIds.add(id); else steamIds.delete(id) }}>
                    Steam Sync Pending
                  </label>
                {:else}
                  {@const label = steamReview ? 'Find Steam Match' : result.igdbEnabled ? 'Find IGDB Match' : 'Review Game'}
                  <button type="button" aria-label={`${label} for ${game.name ?? 'Untitled Game'}`}
                    disabled={loading || saving} onclick={() => find(game)}>{label}</button>
                  {#if steamReview}
                    <button type="button" class="danger" aria-label={`Ignore Steam Match for ${game.name ?? 'Untitled Game'}`}
                      disabled={loading || saving} onclick={() => ignoreSteam(game)}>Ignore</button>
                  {/if}
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if result && !loading}
    <p>{steamReview ? 'No IGDB-linked games are waiting for a Steam match.' :
      steamIgdb ? 'No Steam games need an IGDB match or correction.' :
      steamIgnored ? 'No games are on the Steam Ignore List.' : 'No unlinked games.'}</p>
  {/if}
  {#if result && result.lastPage > 1}
    <div class="actions" aria-label="Metadata Review Pages">
      <button type="button" disabled={result.page === 1 || loading || saving}
        onclick={() => goToPage((result?.page ?? 1) - 1)}>Previous</button>
      <span>Page {result.page} of {result.lastPage}</span>
      <button type="button" disabled={result.page === result.lastPage || loading || saving}
        onclick={() => goToPage((result?.page ?? 1) + 1)}>Next</button>
    </div>
  {/if}
</section>

<style>
  .unlinked { grid-column: 1 / -1; }
  .match-picker { padding: 1rem; border: 1px solid var(--line); border-radius: .65rem; }
  .match-picker .danger { margin-top: .75rem; }
  .matches { list-style: none; padding: 0; margin-bottom: 0; }
  .matches li { display: flex; align-items: center; gap: .75rem; padding: .5rem 0; }
  .matches img { object-fit: contain; flex-shrink: 0; }
  .matches button { margin-left: auto; }
  [hidden] { display: none; }
</style>
