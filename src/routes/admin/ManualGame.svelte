<script lang="ts">
  import { onDestroy } from 'svelte'
  import { catalogChanged, gameHref } from '#lib/catalog'
  import { gameService, type UserMapping } from '#lib/game-service'
  import PlatformField from '#lib/ui/PlatformField.svelte'

  let { mappings, igdb, onSaved }: { igdb: boolean; mappings: UserMapping[]; onSaved: () => void } = $props()
  let nextOwner = 0
  let owners = $state<{ key: number; steamId: string }[]>([])
  let saving = $state(false)
  let error = $state('')
  let created = $state<{ name: string; href: string | null } | null>(null)
  let source = $state<'manual' | 'steam' | 'igdb'>('manual')
  let providerId = $state('')
  let query = $state('')
  let matches = $state<{ id: number; name: string; details?: string }[] | null>(null)
  let searchError = $state('')
  let selectedMatch = $state('')
  let idInput: HTMLInputElement | undefined = $state()
  let searching = $state(false)
  let pendingSearch: AbortController | undefined
  const provider = $derived(source === 'steam' ? 'Steam' : 'IGDB')
  const accounts = $derived([...mappings].sort((a, b) =>
    (a.nickname || a.username).localeCompare(b.nickname || b.username)))

  onDestroy(() => pendingSearch?.abort())

  function clearSearch() {
    pendingSearch?.abort()
    searching = false
    searchError = ''
    matches = null
  }

  function resetProvider() {
    clearSearch()
    providerId = ''
    query = ''
    selectedMatch = ''
  }

  async function search() {
    const title = query.trim()
    if (!title || source === 'manual') return
    clearSearch()
    const request = pendingSearch = new AbortController()
    searching = true
    try {
      const results = source === 'steam'
        ? await gameService.searchSteam(title, request.signal)
        : (await gameService.searchIgdb(title, request.signal)).map(match => ({
          id: match.id, name: match.name,
          details: [match.year, match.type, match.platforms?.join(', ')].filter(Boolean).join(' · '),
        }))
      if (!request.signal.aborted) matches = results
    } catch (failure) {
      if (!request.signal.aborted) searchError = failure instanceof Error ? failure.message : 'Search failed.'
    } finally {
      if (!request.signal.aborted) searching = false
    }
  }

  async function save(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (saving) return
    const form = event.currentTarget
    const data = new FormData(form)
    const cover = data.get('Cover')
    error = ''
    created = null
    if (cover instanceof File && cover.size > 8 * 1024 * 1024) {
      error = 'Choose a cover image up to 8 MB.'
      return
    }

    saving = true
    try {
      const game = await gameService.createManualGame(data)
      catalogChanged()
      created = { name: game.name, href: gameHref(game) }
      form.reset()
      source = 'manual'
      resetProvider()
      owners = []
      onSaved()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not add the game.'
    } finally {
      saving = false
    }
  }
</script>

<section class="panel">
  <h2>Add Game</h2>
  <form onsubmit={save}>
    <fieldset class="control-stack" disabled={saving} aria-label="Game Information">
      <label>Add From
        <select bind:value={source} onchange={resetProvider}>
          <option value="manual">Manual Entry</option>
          <option value="steam">Steam</option>
          <option value="igdb" disabled={!igdb}>IGDB</option>
        </select>
      </label>
      {#if !igdb}<small>IGDB lookup needs Twitch application credentials on the server.</small>{/if}
      {#if source !== 'manual'}
        <label>{source === 'steam' ? 'Steam App ID' : 'IGDB ID'}
          <input name={source === 'steam' ? 'AppId' : 'IgdbId'} required inputmode="numeric" pattern="[0-9]+"
            bind:this={idInput} bind:value={providerId} oninput={() => { selectedMatch = '' }}>
        </label>
        {#if selectedMatch}<p role="status">Selected {selectedMatch}</p>{/if}
        <label>Search {provider} by Title
          <input type="search" maxlength="200" bind:value={query} oninput={clearSearch} onkeydown={event => {
            if (event.key === 'Enter' && !event.isComposing) {
              event.preventDefault()
              void search()
            }
          }}>
        </label>
        <div><button type="button" disabled={searching || !query.trim()} onclick={search}>{searching ? 'Searching…' : 'Search'}</button></div>
        {#if searchError}<p class="error" role="alert">{searchError}</p>{/if}
        {#if matches?.length}
          <ul class="matches" aria-label={`${provider} Search Results`}>
            {#each matches as match (match.id)}
              <li><button type="button" onclick={() => {
                providerId = String(match.id)
                selectedMatch = match.name
                clearSearch()
                idInput?.focus()
              }}>{match.name} · {match.id}{match.details ? ` · ${match.details}` : ''}</button></li>
            {/each}
          </ul>
        {:else if matches}<p role="status">No matching games found.</p>{/if}
      {/if}
      <div class="game-fields">
        <label>{source === 'manual' ? 'Game Title' : 'Custom Title (Optional)'} <input name="Name" required={source === 'manual'} maxlength="200"></label>
        <PlatformField label={source === 'manual' ? 'Platform' : 'Platform (Optional)'}
          name="Platform" role="platform" required={source === 'manual'} />
      </div>
      <small>Missing a label? <a href="/admin?section=platforms">Manage Platforms &amp; Stores</a></small>
      <label>Description <textarea name="Description" rows="3" maxlength="4000"></textarea></label>
      <label>Cover Image <input name="Cover" type="file" accept="image/jpeg,image/png,image/webp"></label>
      {#if source === 'manual'}<details>
        <summary>Match an Imported Game</summary>
        <div class="control-stack">
          <p class="muted">Use the NerdHub game ID, or enter the source and game ID from the store or Playnite export.</p>
          <label>NerdHub Game ID <input name="ExistingGameId" maxlength="24"></label>
          <PlatformField label="Source" role="source" name="LibrarySource" />
          <small>Use the original source spelling to match an existing import.</small>
          <label>Game ID <input name="LibraryGameId" maxlength="250"></label>
        </div>
      </details>{/if}
      <p class="muted">Existing owners stay linked. Enter a new total to update a named owner’s playtime, or leave it blank to keep the current time.</p>
      {#each owners as owner, i (owner.key)}
        <fieldset class="control-stack owner">
          <legend>Owner {i + 1}</legend>
          {#if accounts.length}
            <label>Account
              <select name={`Owners[${i}].SteamId`} bind:value={owner.steamId}>
                <option value="">Enter an Owner Name</option>
                {#each accounts as account (account.steamId)}
                  <option value={account.steamId}>{account.nickname || account.username} ({account.steamId})</option>
                {/each}
              </select>
            </label>
          {/if}
          {#if !owner.steamId}
            <label>Owner Name <input name={`Owners[${i}].Name`} required maxlength="80"></label>
          {/if}
          <label>Playtime in Minutes <input name={`Owners[${i}].PlaytimeMinutes`} type="number" min="0" max="10000000" step="1"></label>
          <div><button type="button" onclick={() => { owners = owners.filter(item => item.key !== owner.key) }}>Remove Owner</button></div>
        </fieldset>
      {/each}
      <div class="actions">
        <button type="submit">{saving ? 'Adding…' : 'Add to Library'}</button>
        <button type="button" disabled={owners.length >= 100} onclick={() => owners.push({ key: nextOwner++, steamId: '' })}>Add Owner</button>
      </div>
    </fieldset>
  </form>
  {#if error}<p role="alert" class="error">{error}</p>{/if}
  {#if created}
    <p role="status">Saved {created.name} to the library. {#if created.href}<a href={created.href}>View Game</a>{/if}</p>
  {/if}
</section>

<style>
  fieldset { border: 0; margin: 0; min-inline-size: 0; padding: 0; max-height: none; overflow: visible; }
  .game-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: .65rem; }
  .owner { border-block-start: 1px solid var(--line); padding-block: .5rem; }
  legend { padding-inline-end: .4rem; }
  .matches { display: grid; gap: .35rem; max-height: 16rem; overflow: auto; padding: 0; margin: 0; list-style: none; }
  .matches button { text-align: start; }
</style>
