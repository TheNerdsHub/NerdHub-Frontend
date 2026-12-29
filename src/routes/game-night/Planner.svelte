<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { api, formatDateTime } from '#lib/services'
  import type { GameOffer, PartyPlay } from '#lib/game-service'
  import PlatformField from '#lib/ui/PlatformField.svelte'
  import { rememberGameList } from '#lib/game-return'
  import { ownerIndex, ownerLabels } from '#lib/catalog'

  type Pick = {
    id: string; editionId?: string; name: string; owners: string[]; host: string | null; buyers: string[]
    buyersNeeded: number; free: boolean; unknown: boolean; reason: string; offer: GameOffer | null
    mode: { unverified: boolean; minPlayers: number | null; maxPlayers: number | null; connection: string; edition: string | null; stores: string[]; mod: PartyPlay['mod'] }
  }
  type Results = { checkedPicks: Pick[]; items: Pick[]; total: number; page: number; last: number }
  let owners = $state.raw(ownerIndex([]))
  const labels = $derived(Array.from(owners.labels, ([steamId, username]) => ({ steamId, username }))
    .sort((a, b) => a.username.localeCompare(b.username)))
  let loading = $state(true)
  let loadFailed = $state(false)
  let filter = $state('')
  let players = $state<string[]>([])
  let size = $state<number>()
  let mods = $state('include')
  let store = $state('')
  let maxBuyers = $state(0)
  let allowUnknown = $state(false)
  let inPerson = $state(false)
  let results = $state<Results>()
  let saved = $state<Pick[]>([])
  type Shortlist = { players: number; items: { gameId: string; name: string; note: string }[] }
  let shared = $state<Shortlist>()
  let sharedError = $state(false)
  let status = $state('both')
  let busy = $state(false)
  let error = $state('')
  let published = $state(false)
  let invalid = $state<string[]>([])
  let changed = $state<string[]>([])
  let checkingPicks = $state(false)
  let heading = $state<HTMLHeadingElement>()
  let title = $state<HTMLHeadingElement>()
  let playerList = $state<HTMLDivElement>()
  let initialLists: Promise<unknown>
  let playerScroll = 0
  const stop = new AbortController()
  const plan = $derived({ players, size: size ?? players.length, mods, store, maxBuyers, allowUnknown, inPerson, status: mods === 'include' ? status : 'confirmed' })
  const query = $derived(filter.trim().toLowerCase())
  const visible = $derived(labels.length > 6 && query
    ? labels.filter(entry => entry.username.toLowerCase().includes(query))
    : labels)
  const valid = $derived(plan.size >= 2 && plan.size <= players.length && players.length <= 100)
  const group = (match: Pick) => match.mode.unverified ? 'Unverified Games' : match.unknown ? 'Unverified Crossplay' : match.buyersNeeded ? 'Needs Purchases'
    : match.host ? 'Needs a Host' : 'Playable Now'
  const groups = ['Playable Now', 'Needs a Host', 'Needs Purchases', 'Unverified Crossplay', 'Unverified Games']

  const restorePosition = rememberGameList('game-night', () => ({
    players: [...players], size, filter, mods, store, status, maxBuyers, allowUnknown, inPerson,
    page: results?.page, saved: $state.snapshot(saved), changed: [...changed], playerScroll: playerList?.scrollTop ?? 0,
  }), draft => {
    players = draft.players
    size = draft.size
    filter = draft.filter
    mods = draft.mods
    store = draft.store
    status = draft.status
    maxBuyers = draft.maxBuyers
    allowUnknown = draft.allowUnknown
    inPerson = draft.inPerson
    saved = draft.saved
    changed = draft.changed
    playerScroll = draft.playerScroll
    checkingPicks = saved.length > 0
    if (draft.page) void find(draft.page, true)
    else void finishRestore()
  })

  async function finishRestore() {
    // Both lists can change the page height. The shared list may also own
    // the link we are returning to, even before the first search.
    await initialLists
    await tick()
    if (stop.signal.aborted) return
    if (playerList) playerList.scrollTop = playerScroll
    await restorePosition(heading ?? title)
  }

  async function load() {
    loading = true
    loadFailed = false
    try { owners = ownerIndex(await ownerLabels(fetch)) }
    catch { loadFailed = true }
    finally { loading = false }
  }
  async function loadShared() {
    sharedError = false
    try { shared = await api.get<Shortlist>('/api/party/shortlists', stop.signal) }
    catch { if (!stop.signal.aborted) sharedError = true }
  }
  onMount(() => {
    initialLists = Promise.all([loadShared(), load()])
    return () => stop.abort()
  })

  function selectPlayer(id: string, checked: boolean) {
    // Filtering the list unmounts checkboxes, but those players stay selected.
    players = checked ? [...players, id] : players.filter(player => player !== id)
    size = undefined
    reset()
  }
  function reset() {
    results = undefined
    saved = []
    invalid = []
    changed = []
    checkingPicks = false
    published = false
    error = ''
  }
  async function find(page = 1, restoring = false) {
    if (!valid || busy) return
    busy = true
    error = ''
    try {
      const response = await api.post<Results>('/api/party/plan?page=' + page, {
        ...plan, checkPicks: saved.map(item => item.id),
      })
      if (stop.signal.aborted) return
      results = response
      const refreshed = new Map(response.checkedPicks.map(item => [item.id, item]))
      invalid = saved.filter(item => !refreshed.has(item.id)).map(item => item.id)
      changed = saved.filter(item => {
        const current = refreshed.get(item.id)
        return current && (changed.includes(item.id) || JSON.stringify(item) !== JSON.stringify(current))
      }).map(item => item.id)
      saved = saved.map(item => refreshed.get(item.id) ?? item)
      checkingPicks = false
      await tick()
      if (restoring) await finishRestore()
      else heading?.focus()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not load matches.'
    } finally { busy = false }
  }
  function toggle(pick: Pick) {
    published = false
    invalid = invalid.filter(id => id !== pick.id)
    changed = changed.filter(id => id !== pick.id)
    saved = saved.some(item => item.id === pick.id) ? saved.filter(item => item.id !== pick.id) : [...saved, pick]
  }
  async function create() {
    if (!saved.length || busy || invalid.length || checkingPicks) return
    busy = true
    published = false
    error = ''
    try {
      shared = await api.post<Shortlist>('/api/party/shortlists',
        { plan, games: saved.map(match => match.id) })
      published = true
      changed = []
    } catch (failure) { error = failure instanceof Error ? failure.message : 'Unable to save this shortlist.' }
    finally { busy = false }
  }
</script>

<h1 bind:this={title} tabindex="-1">Game Night</h1>
<p class="muted">Pick who’s playing. We’ll check confirmed modes, compatible editions and copies before suggesting a game.</p>
<div class="planner">
  <form class="panel control-stack" onsubmit={event => { event.preventDefault(); void find() }}>
    <fieldset class="control-stack" disabled={busy}>
      <legend>Players ({players.length})</legend>
      {#if loading}<p role="status">Loading players…</p>
      {:else if loadFailed}<p role="alert">Could not load players. <button type="button" onclick={load}>Retry</button></p>
      {:else if !labels.length}<p>No linked accounts yet.</p>
      {:else}
        {#if labels.length > 6}<input type="search" aria-label="Search Players" placeholder="Search Players" bind:value={filter}>{/if}
        <div class="players" bind:this={playerList}>
          {#each visible as account (account.steamId)}
            <label><input type="checkbox" checked={players.includes(account.steamId)}
              onchange={event => selectPlayer(account.steamId, event.currentTarget.checked)}>
              <span>{account.username}{#if (owners.counts.get(account.username) ?? 0) > 1}
                <small> · …{account.steamId.slice(-4)}</small>{/if}</span>
            </label>
          {:else}<p>No matching players.</p>{/each}
        </div>
      {/if}
    </fieldset>
    <fieldset class="control-stack" disabled={busy} onchange={reset}>
      <legend>Requirements</legend>
      <label>Group Size
        <select bind:value={size}>
          <option value={undefined}>Everyone ({players.length})</option>
          {#each Array.from({ length: Math.max(0, players.length - 2) }, (_, i) => i + 2) as count}
            <option value={count}>{count} Players</option>
          {/each}
        </select>
      </label>
      <label>Purchases
        <select bind:value={maxBuyers}>
          <option value={0}>No Purchases</option>
          <option value={1}>One Discounted Copy</option>
          <option value={2}>Up to Two Discounted Copies</option>
        </select>
      </label>
      <label>Mods
        <select bind:value={mods}>
          <option value="include">Include Confirmed Mods</option><option value="off">No Mods</option><option value="only">Mods Only</option>
        </select>
      </label>
      <label>Party Play Status
        <select value={plan.status} disabled={mods !== 'include'} onchange={event => status = event.currentTarget.value}>
          <option value="both">Confirmed &amp; Unverified</option>
          <option value="confirmed">Confirmed Only</option>
          <option value="unverified">Unverified Only</option>
        </select>
      </label>
      <small class="muted">{mods === 'include' ? 'Unverified games are shared titles that still need a multiplayer review.' : 'Only confirmed games have information about mods.'}</small>
      <PlatformField label="Store or Platform" role="copy" bind:value={store} placeholder="Any" />
      <label><input type="checkbox" bind:checked={inPerson}> Include Local and LAN Games</label>
      <label><input type="checkbox" bind:checked={allowUnknown}> Include Unverified Crossplay</label>
    </fieldset>
    <button class="primary" disabled={busy || !valid}>{busy ? 'Checking…' : 'Find Games'}</button>
    {#if !valid}<small class="muted">Select 2 to 100 players.</small>{/if}
  </form>

  <div class="results">
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if saved.length}
      <section class="panel shortlist">
        <h2>Shortlist · {saved.length} of 5</h2>
        <div class="filter-list">
          {#each saved as match (match.id)}
            <button disabled={busy} onclick={() => toggle(match)} aria-label={'Remove ' + match.name}>{match.name} ×</button>
          {/each}
        </div>
        {#if checkingPicks}
          <p role="status">Run Find Games to verify these picks before sharing.</p>
        {:else}
          {#if invalid.length}
            <p role="alert">No longer available for this group. Remove {saved.filter(item => invalid.includes(item.id)).map(item => item.name).join(', ')} before saving.</p>
          {/if}
          {#if changed.length}
            <p role="status">Match details changed for {saved.filter(item => changed.includes(item.id)).map(item => item.name).join(', ')}. Review the updated matches before saving.</p>
          {/if}
        {/if}
        <p class="muted">Everyone can view the saved list here or with /shortlist in Discord. Player names stay private.</p>
        <button disabled={busy || !shared || published || checkingPicks || !!invalid.length} onclick={create}>{shared?.items.length ? 'Replace Group Shortlist' : 'Save Group Shortlist'}</button>
        {#if published}<p role="status">Group shortlist saved.</p>{/if}
      </section>
    {/if}
    {#if sharedError}
      <p role="alert">Couldn’t load the group shortlist. <button onclick={loadShared}>Retry</button></p>
    {:else if shared?.items.length}
      <section class="panel shortlist">
        <h2>Group Shortlist · {shared.players} Players</h2>
        {#each shared.items as item}
          <p><a href={'/games/' + item.gameId} data-return-source="shared">{item.name}</a> · {item.note}</p>
        {/each}
        <p class="muted">Preview with /shortlist in Discord. Choose “Post to this channel” to share.</p>
      </section>
    {/if}

    {#if results}
      <h2 tabindex="-1" bind:this={heading}>{results.total} {results.total === 1 ? 'Match' : 'Matches'} for {plan.size} Players</h2>
      {#if !results.total}
        <p class="panel">{plan.status === 'confirmed' ? 'No confirmed modes match.' : plan.status === 'unverified' ? 'No unverified shared games match.' : 'No games match.'} Try fewer players, another store or allowing mods. <a href="/games">Browse Every Game</a>.</p>
      {/if}
      {#each groups as label}
        {@const matches = results.items.filter(match => group(match) === label)}
        {#if matches.length}
          <h3>{label}</h3>
          {#each matches as match (match.id)}
            {@const selected = saved.some(item => item.id === match.id)}
            {@const mode = match.mode}
            <article class="panel">
              <div class="section-heading">
                <h3><a href={`/games/${match.editionId ?? match.id}`} data-return-source="match">{match.name}</a></h3>
                <button disabled={busy || (!selected && saved.length === 5)} aria-pressed={selected}
                  onclick={() => toggle(match)}>{selected ? 'Shortlisted' : 'Add to Shortlist'}</button>
              </div>
              <p>{match.reason}{match.host ? ' · Host ' + match.host : ''}</p>
              {#if mode.edition}<p>Edition · {mode.edition}</p>{/if}
              <div class="tag-list">
                {#if !mode.unverified}
                <span>{mode.minPlayers}{mode.maxPlayers !== mode.minPlayers ? '–' + mode.maxPlayers : ''} players</span>
                <span>{mode.connection}</span>
                {/if}
                {#each mode.stores as platform}<span>{platform}</span>{/each}
              </div>
              {#if mode.mod}
                <p><strong>{mode.mod.name ?? 'Mod Required'}</strong> {mode.mod.version ?? ''} · {mode.mod.allPlayers ? 'Everyone installs' : 'Host installs'}
                  {#if mode.mod.setupUrl?.startsWith('https://')} · <a href={mode.mod.setupUrl} target="_blank" rel="noreferrer">Setup Guide</a>{/if}
                </p>
              {/if}
              {#if match.owners.length && !match.host}<p class="muted">Owners · {match.owners.join(', ')}</p>{/if}
              {#if match.buyersNeeded && match.offer?.price}
                <p>{match.buyers.length ? match.buyers.join(', ') + ' · ' : ''}
                  {match.offer.store} · {match.offer.price.finalFormatted || (match.offer.price.final / 100).toFixed(2) + ' ' + match.offer.price.currency} per copy
                  {#if match.offer.expiry} · Ends {formatDateTime(match.offer.expiry)}{/if}</p>
              {/if}
            </article>
          {/each}
        {/if}
      {/each}
      {#if results.last > 1}
        <nav class="pagination" aria-label="Matches">
          <button disabled={busy || results.page === 1} onclick={() => results && find(results.page - 1)}>Previous</button>
          {results.page} of {results.last}
          <button disabled={busy || results.page === results.last} onclick={() => results && find(results.page + 1)}>Next</button>
        </nav>
      {/if}
    {:else}
      <section class="panel">
        <h2>Start with Games You Own</h2>
        <p>Pick at least two people to find games they can play together. Free games and single-copy hosts count too.</p>
        <p class="muted">Missing a mode? Open the game and suggest it for review under Party Play.</p>
        <a href="/games">Browse the Library</a>
      </section>
    {/if}
  </div>
</div>

<style>
  .planner { display: grid; gap: 1.25rem; align-items: start; margin-block: 1.25rem; }
  .results { min-width: 0; }
  fieldset { padding: 0; border: 0; max-height: none; }
  legend { margin-bottom: .65rem; }
  .players { max-height: 15rem; overflow: auto; }
  .players label { min-height: 2.6rem; flex-wrap: nowrap; }
  .players span { overflow-wrap: anywhere; min-inline-size: 0; }
  select, input:not([type=checkbox]) { width: 100%; }
  article, .shortlist { margin-bottom: 1rem; }
  .shortlist { border-color: var(--accent); }
  .shortlist > p { margin-top: .65rem; }
  .section-heading { margin-bottom: .65rem; }
  article p:last-child { margin-bottom: 0; }
  h2 { scroll-margin-top: 1rem; }
  .shortlist { overflow-wrap: anywhere; }
  @media (min-width: 53rem) {
    .planner { grid-template-columns: 20rem minmax(0, 1fr); }
  }
</style>
