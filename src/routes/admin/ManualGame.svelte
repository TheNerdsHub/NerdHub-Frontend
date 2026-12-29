<script lang="ts">
  import { onDestroy } from 'svelte'
  import { HttpError } from '#lib/api'
  import { catalogChanged, gameHref } from '#lib/catalog'
  import { gameService, type UserMapping } from '#lib/game-service'
  import { submissions, suggestionQuery, type Source, type SubmissionOptions, type Suggestion } from '#lib/game-submissions'
  import { useSession } from '#lib/session.svelte'
  import PlatformField from '#lib/ui/PlatformField.svelte'

  let { admin = false, mappings = [], igdb, onSaved }: {
    admin?: boolean; igdb?: boolean; mappings?: UserMapping[]; onSaved?: () => void
  } = $props()
  const session = useSession()
  const managing = $derived(admin && session.canAdmin)
  let options = $state<SubmissionOptions>()
  let retry = $state(0)
  let optionsFailed = $state(false)
  let addMe = $state(true)
  let name = $state('')
  let platform = $state('')
  let nextOwner = 0
  let owners = $state<{ key: number; steamId: string }[]>([])
  let saving = $state(false)
  let error = $state('')
  let created = $state<{ name: string; href: string | null } | null>(null)
  let source = $state<Source>('manual')
  let providerId = $state('')
  let query = $state('')
  let matches = $state<{ id: number; name: string; details?: string }[] | null>(null)
  let searchError = $state('')
  let selectedMatch = $state('')
  let idInput: HTMLInputElement | undefined = $state()
  let searching = $state(false)
  let pendingSearch: AbortController | undefined
  const provider = $derived(source === 'steam' ? 'Steam' : 'IGDB')
  const igdbAvailable = $derived(options?.igdb ?? igdb ?? false)
  const accounts = $derived([...mappings].sort((a, b) =>
    (a.nickname || a.username).localeCompare(b.nickname || b.username)))

  $effect(() => {
    void retry
    if (managing && !session.user) return
    const controller = new AbortController()
    optionsFailed = false
    void submissions.options(controller.signal).then(value => {
      if (!controller.signal.aborted) options = value
    }).catch(() => { if (!controller.signal.aborted) optionsFailed = true })
    return () => controller.abort()
  })

  const title = $derived(source === 'manual' ? name : selectedMatch || query || (managing ? name : ''))
  const criteria = $derived(suggestionQuery(source, title, platform, providerId))
  let suggestions = $state.raw<Suggestion[]>([])
  let checking = $state(false)
  let checkFailed = $state(false)
  let refresh = $state(0)
  const duplicate = $derived(suggestions.some(match => match.duplicate))
  const blocked = $derived((source !== 'manual' && !providerId) ||
    (!managing && duplicate) || (!!session.user && addMe && (!options?.owner || !options.ownerRevision)))

  $effect(() => {
    void refresh
    const params = criteria
    suggestions = []
    checking = !!params
    checkFailed = false
    if (!params) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const result = await submissions.suggestions(params, controller.signal)
        if (!controller.signal.aborted) suggestions = result
      } catch {
        if (!controller.signal.aborted) checkFailed = true
      } finally {
        if (!controller.signal.aborted) checking = false
      }
    }, 220)
    return () => { clearTimeout(timer); controller.abort() }
  })

  onDestroy(() => pendingSearch?.abort())

  function clearSearch() {
    pendingSearch?.abort()
    searching = false
    searchError = ''
    matches = null
  }

  function resetProvider(keep?: 'query' | 'id') {
    clearSearch()
    if (keep !== 'id') providerId = ''
    if (keep !== 'query') query = ''
    selectedMatch = ''
    created = null
    error = ''
  }

  async function search() {
    const title = query.trim()
    if (!title || source === 'manual') return
    resetProvider('query')
    const request = pendingSearch = new AbortController()
    searching = true
    try {
      const results = await submissions.search(source, title, request.signal)
      if (!request.signal.aborted) matches = results.map(match => ({
        id: match.id, name: match.name,
        details: [match.year, match.type, match.platforms?.join(', ')].filter(Boolean).join(' · '),
      }))
    } catch (failure) {
      if (!request.signal.aborted) searchError = failure instanceof Error ? failure.message : 'Search failed.'
    } finally {
      if (!request.signal.aborted) searching = false
    }
  }

  async function save(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (saving || blocked || checking) return
    const form = event.currentTarget
    const data = new FormData(form)
    const cover = data.get('Cover')
    if (cover instanceof File && !cover.size && !cover.name) data.delete('Cover')
    // Unchecked HTML checkboxes are omitted. Always send the member's choice.
    data.set('AddMe', String(!!session.user && addMe))
    if (session.user && addMe && options?.ownerRevision) data.set('ExpectedOwner', options.ownerRevision)
    error = ''
    created = null
    if (cover instanceof File && cover.size > 8 * 1024 * 1024) {
      error = 'Choose a cover image up to 8 MB.'
      return
    }

    saving = true
    try {
      const game = managing ? await gameService.createManualGame(data) : await submissions.create(data)
      catalogChanged()
      form.reset()
      source = 'manual'
      resetProvider()
      name = platform = ''
      addMe = true
      owners = []
      created = { name: game.name, href: gameHref(game) }
      onSaved?.()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not add the game.'
      if (failure instanceof HttpError && failure.status === 409 && data.has('ExpectedOwner')) {
        options = undefined
        retry++
      }
      refresh++
    } finally {
      saving = false
    }
  }
</script>

<section class="panel">
  {#if managing}
    <h2>Add Game</h2>
  {:else}
    <h1>Add Game</h1>
    <p class="muted">Add a new game to the shared library. Check for existing titles before saving.</p>
    {#if session.canAdmin}<p><a href="/admin?section=games&tool=add">Manage imports and additional owners in Admin</a></p>{/if}
  {/if}
  <form onsubmit={save}>
    <fieldset class="control-stack" disabled={saving} aria-label="Game Information">
      <label>Add From
        <select bind:value={source} onchange={() => resetProvider()}>
          <option value="manual">Manual Entry</option>
          <option value="steam">Steam</option>
          <option value="igdb" disabled={!igdbAvailable}>IGDB</option>
        </select>
      </label>
      {#if managing && !igdbAvailable}<small>IGDB lookup needs Twitch application credentials on the server.</small>{/if}
      {#if optionsFailed}
        <p role="alert" class="error">Could not check your account or available providers.
          <button type="button" onclick={() => retry++}>Retry</button>
        </p>
      {/if}
      {#if source !== 'manual'}
        <label>{source === 'steam' ? 'Steam App ID' : 'IGDB ID'}
          <input name={source === 'steam' ? 'AppId' : 'IgdbId'} required inputmode="numeric" pattern="[0-9]+"
            bind:this={idInput} bind:value={providerId} oninput={() => resetProvider('id')}>
        </label>
        {#if selectedMatch}<p role="status">Selected {selectedMatch}</p>{/if}
        <label>Search {provider} by Title
          <input type="search" maxlength="200" bind:value={query} oninput={() => resetProvider('query')} onkeydown={event => {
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
        {#if source === 'manual' || managing}
          <label>{source === 'manual' ? 'Game Title' : 'Custom Title (Optional)'} <input name="Name" required={source === 'manual'} maxlength="200" bind:value={name}></label>
        {/if}
        <PlatformField label={source === 'manual' ? 'Platform' : 'Platform (Optional)'}
          name="Platform" role="platform" required={source === 'manual'} bind:value={platform} />
      </div>
      {#if managing}<small>Missing a label? <a href="/admin?section=platforms">Manage Platforms &amp; Stores</a></small>{/if}
      <div aria-live="polite">
        {#if checking}
          <small>Checking the library…</small>
        {:else if checkFailed}
          <small>Suggestions are unavailable. {#if !managing}The library will check for duplicates when you save.{/if}
            <button type="button" onclick={() => refresh++}>Retry</button>
          </small>
        {:else if suggestions.length}
          <section class="suggestions" aria-label="Did you mean?">
            <h3>Did you mean?</h3>
            <small>Open a game in a new tab to compare it with this entry.</small>
            <ul>
              {#each suggestions as suggestion (suggestion.id)}
                <li>
                  <a href={`/games/${suggestion.id}`} target="_blank" rel="noopener">{suggestion.name}</a>
                  <small>{[suggestion.platform, suggestion.appId && 'Steam ' + suggestion.appId,
                    suggestion.igdbId && 'IGDB ' + suggestion.igdbId, suggestion.reason,
                    suggestion.matchedAs && '“' + suggestion.matchedAs + '”'].filter(Boolean).join(' · ')}</small>
                </li>
              {/each}
            </ul>
            {#if duplicate && !managing}
              <strong>This game is already in the library. Open the existing game or check your entry.</strong>
            {:else if duplicate && source !== 'manual'}
              <strong>Saving this provider ID updates the existing game.</strong>
            {/if}
          </section>
        {:else if criteria}<small>No matching games in the library.</small>{/if}
      </div>
      {#if source === 'manual' || managing}
        <label>Description <textarea name="Description" rows="3" maxlength="4000"></textarea></label>
        <label>Cover Image <input name="Cover" type="file" accept="image/jpeg,image/png,image/webp"></label>
      {:else}
        <small>{provider} supplies the game title, description and artwork.</small>
      {/if}
      {#if session.user}
        <div>
          <label><input type="checkbox" defaultChecked bind:checked={addMe}>Add me as an owner</label>
          {#if addMe && options?.owner}
            <small>Other members will see {options.owner} {options.linked ? 'from your verified Steam account' : 'as a named owner'}.</small>
          {:else if addMe && !optionsFailed}<small>Checking your account…</small>{/if}
        </div>
      {/if}
      {#if managing && source === 'manual'}<details>
        <summary>Match an Imported Game</summary>
        <div class="control-stack">
          <p class="muted">Use the NerdHub game ID, or enter the source and game ID from the store or Playnite export.</p>
          <label>NerdHub Game ID <input name="ExistingGameId" maxlength="24"></label>
          <PlatformField label="Source" role="source" name="LibrarySource" />
          <small>Use the original source spelling to match an existing import.</small>
          <label>Game ID <input name="LibraryGameId" maxlength="250"></label>
        </div>
      </details>{/if}
      {#if managing}<p class="muted">Existing owners stay linked. Enter a new total to update a named owner’s playtime, or leave it blank to keep the current time.</p>{/if}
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
        <button type="submit" disabled={checking || blocked}>{saving ? 'Adding…' : 'Add to Library'}</button>
        {#if managing}<button type="button" disabled={owners.length >= 100} onclick={() => owners.push({ key: nextOwner++, steamId: '' })}>Add Owner</button>{/if}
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
  .suggestions { padding: .8rem; border-inline-start: .25rem solid var(--gold); border-radius: .4rem; background: var(--hover); }
  .suggestions h3 { margin: 0 0 .25rem; }
  .suggestions ul { list-style: none; padding: 0; margin: .4rem 0 0; }
  .suggestions li { display: flex; flex-wrap: wrap; align-items: baseline; gap: .2rem .65rem; margin-block: .35rem; }
  .suggestions a { overflow-wrap: anywhere; padding-block: .35rem; }
</style>
