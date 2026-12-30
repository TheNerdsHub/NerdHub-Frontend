<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte'
  import { invalidate } from '$app/navigation'
  import { HttpError } from '#lib/api'
  import { catalogChanged } from '#lib/catalog'
  import { gameService, type GameDetails, type UserMapping } from '#lib/game-service'
  import { asLines, gameLinks, listFields, metadataEdits, readable, requirements, selectedSystems, storePreview,
    type Choice, type Editor } from '#lib/game-editor'
  import { choices, platforms } from '#lib/platforms'
  import PlatformField from '#lib/ui/PlatformField.svelte'
  import ArtworkPicker from './ArtworkPicker.svelte'
  import ProviderMatch from './ProviderMatch.svelte'
  import StoreLinks from './StoreLinks.svelte'
  import AvailabilityRefresh from '#lib/ui/AvailabilityRefresh.svelte'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { editor, owners, onClose, onParty, focus, refresh, dirty = $bindable(false), busy = $bindable(false) }: {
    editor: Editor; owners: UserMapping[]; onClose: () => void; onParty: (id: string) => void; dirty: boolean; busy: boolean
    focus?: 'provider' | 'stores'; refresh: (section: 'provider' | 'stores') => void
  } = $props()
  const formId = $props.id()
  const game = untrack(() => editor.edition)
  // Only set the initial state when this edition mounts. Updating a reactive
  // open attribute on form activity would undo manual folds and Expand All.
  function initiallyOpen(section: HTMLDetailsElement, open: boolean) {
    section.open = open
  }
  let platformName = $state(game.platformName ?? '')
  let source = $state(game.librarySource ?? '')
  let restoring = $state<string[]>([])
  let systems = $state(selectedSystems(game))
  let nextKey = 0
  let stores = $state(untrack(() => gameLinks(editor)))
  const preview = $derived(storePreview(editor, stores, $platforms.entries))
  let header = $state<Choice>()
  let portrait = $state<Choice>()
  let uploading = $state(false)
  let saving = $state(false)
  let error = $state('')
  let rawOwners = $state<UserMapping[]>()
  let accountError = $state('')
  const named = game.manualOwners ?? []
  let removed = $state<string[]>([])
  let conflict = $state(false)
  let links = $state((game.ownerLinks ?? []).map(link => ({ ...link, key: nextKey++ })))
  const accounts = $derived([...(rawOwners ?? owners)].sort((a, b) =>
    (a.nickname || a.username).localeCompare(b.nickname || b.username)))
  const supported = $derived(choices($platforms.entries, 'system'))
  const systemName = (id: string) => {
    const entry = $platforms.entries.find(row => row.id === id)
    return entry?.systemLabel || entry?.name || id
  }
  function restore(key: string) {
    restoring = restoring.includes(key) ? restoring.filter(name => name !== key) : [...restoring, key]
    dirty = true
  }
  function change() { dirty = true }

  function revealInvalid(event: Event & { currentTarget: HTMLFormElement }) {
    const field = event.target
    if (!(field instanceof HTMLElement)) return
    // WebKit can skip native focus when the control was folded at submit time.
    // Reveal every invalid section, then focus only the first invalid control.
    for (let section = field.closest('details'); section; section = section.parentElement?.closest('details') ?? null)
      section.open = true
    if (event.currentTarget.querySelector('input:invalid, select:invalid, textarea:invalid') === field)
      requestAnimationFrame(() => {
        if (field.isConnected && field.matches(':invalid') && document.activeElement !== field) field.focus()
      })
  }

  async function loadAccounts() {
    accountError = ''
    try { rawOwners = await gameService.getSteamMappings() }
    catch { accountError = 'Could not load all Steam accounts.' }
  }
  let storeSummary: HTMLElement
  let providerSummary: HTMLElement
  onMount(() => {
    if (focus === 'stores') storeSummary.focus()
    if (focus === 'provider') providerSummary.focus()
    void loadAccounts()
  })
  let disposed = false
  onDestroy(() => { disposed = true })

  async function reload() {
    catalogChanged()
    await invalidate('nerdhub:game-details')
    // The user may already be editing a different game in this route.
    if (!disposed) onClose()
  }

  async function save(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (busy || uploading || conflict) return
    const changes = metadataEdits(new FormData(event.currentTarget), editor, restoring, systems, preview, header, portrait)
    const ownerLinks = links.map(({ steamId, platform }) => ({ steamId, platform: platform.trim() }))
    const original = game.ownerLinks ?? []
    if (ownerLinks.length !== original.length || ownerLinks.some((link, i) =>
      link.steamId !== original[i].steamId || link.platform !== original[i].platform)) changes.ownerLinks = ownerLinks
    if (removed.length) changes.removeNamedOwners = removed
    if (!Object.keys(changes).length) return onClose()
    if (game.id !== editor.rootId) changes.expectedRootId = editor.rootId
    busy = saving = true
    error = ''
    try {
      await gameService.editDetails(game.id, changes, game.editRevision)
      await reload()
    } catch (failure) {
      conflict = failure instanceof HttpError && failure.status === 409
      error = failure instanceof Error ? failure.message : 'Could not save game details.'
    } finally {
      busy = saving = false
    }
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

{#snippet origin(key: keyof GameDetails, label: string)}
  {@const manual = editor.manualFields.includes(key)}
  {@const reset = restoring.includes(key)}
  <div class="origin">
    <small>Saved · {manual ? 'Manual' : editor.sources[key] ?? (game[key] ? 'Source unrecorded' : 'Empty')}</small>
    {#if manual && Object.hasOwn(editor.defaults, key)}
      <button type="button" aria-pressed={reset} onclick={() => restore(key)}>
        {reset ? 'Keep edited ' : 'Restore '}{label}
      </button>
      <small class:pending={reset}>{reset ? 'After saving' : editor.sources[key] ?? 'Previous value'} · {readable(editor.defaults[key])}</small>
    {/if}
  </div>
{/snippet}

<div class="record">
  <strong>{game.name}</strong>
  {#if game.appid} · Steam {game.appid}{/if}
  {#if game.igdbId} · IGDB {game.igdbId}{/if}
  {#if !game.appid && !game.igdbId} · {game.librarySource || 'Manual entry'}{/if}
  <small>Edition {game.id} · <span>Revision {game.editRevision}</span></small>
</div>
<form id={formId} onsubmit={save} oninput={change} oninvalidcapture={revealInvalid}>
  <fieldset class="control-stack" disabled={busy}>
    <details use:initiallyOpen={!focus}>
      <summary>Basic Information</summary>
      <p class="muted">Clearing a field keeps it empty on refresh. Restore uses the saved default and resumes sync for that field.</p>
      <div class="metadata">
        <div>
          <label>Game Title <input name="name" value={game.name} required maxlength="200" disabled={restoring.includes('name')}></label>
          {@render origin('name', 'Game Title')}
        </div>
        <div>
          <label for="searchAliases">Search Aliases</label>
          <textarea id="searchAliases" name="searchAliases" rows="2" maxlength="6431" aria-describedby="alias-help"
            value={asLines(game.searchAliases)}></textarea>
          <small id="alias-help">Local to this edition. One alternate name per line, up to 32 names of 200 characters each.</small>
        </div>
        <div>
          <PlatformField label="Platform" name="platformName" role="platform" bind:value={platformName} disabled={restoring.includes('platformName')} />
          {@render origin('platformName', 'Platform')}
        </div>
        <div>
          <PlatformField label="Library Source" name="librarySource" role="source" bind:value={source} disabled={restoring.includes('librarySource')} />
          {@render origin('librarySource', 'Library Source')}
          <small>Changing this label keeps the import ID and existing copies.</small>
        </div>
        <div>
          <label>Summary <textarea name="shortDescription" value={game.shortDescription ?? ''} rows="5" maxlength="4000"
            disabled={restoring.includes('shortDescription')}></textarea></label>
          {@render origin('shortDescription', 'Summary')}
        </div>
        <label>Game Notes
          <textarea name="notes" value={game.notes ?? ''} rows="5" maxlength="12000"
            placeholder="Recommended settings, emulator or recomp setup, and required mods"></textarea>
          <small>Local notes are visible to everyone on the game page.</small>
        </label>
      </div>
    </details>
    <details>
      <summary>Descriptions, Credits &amp; Tags</summary>
      <div class="metadata">
        {#each [['detailedDescription', 'Detailed Description'], ['aboutTheGame', 'About the Game']] as [key, label]}
          <div>
            <label>{label}<textarea name={key} rows="6" maxlength="50000" disabled={restoring.includes(key)}
              value={key === 'detailedDescription' ? game.detailedDescription ?? '' : game.aboutTheGame ?? ''}></textarea></label>
            {@render origin(key === 'detailedDescription' ? 'detailedDescription' : 'aboutTheGame', label)}
          </div>
        {/each}
        {#each listFields as [key, label]}
          <div>
            <label>{label}<textarea name={key} rows="3" maxlength="10303" disabled={restoring.includes(key)}
              value={asLines(game[key])} placeholder="One per line"></textarea></label>
            {@render origin(key, label)}
          </div>
        {/each}
        <div>
          <label>Release Date <input name="releaseDate" value={game.releaseDate?.date ?? ''} placeholder="YYYY-MM-DD"
            disabled={restoring.includes('releaseDate')} maxlength="100" aria-describedby="release-date-format"></label>
          <small id="release-date-format">Keep the saved date when changing Coming Soon. For a new date, use YYYY-MM-DD or leave it blank.</small>
          <label><input type="checkbox" name="comingSoon" checked={game.releaseDate?.comingSoon} disabled={restoring.includes('releaseDate')}> Coming Soon</label>
          {@render origin('releaseDate', 'Release Date')}
        </div>
        <div>
          <label>Website <input name="website" value={game.website ?? ''} maxlength="2048" placeholder="https://"
            disabled={restoring.includes('website')}></label>
          {@render origin('website', 'Website')}
        </div>
      </div>
    </details>
    <details>
      <summary>Systems &amp; Requirements</summary>
      <fieldset disabled={restoring.includes('platforms')}>
        <legend>Supported Systems</legend>
        <div class="actions">
          {#each supported as entry (entry.id)}
            <label><input type="checkbox" value={entry.id} bind:group={systems}>{entry.systemLabel || entry.name}</label>
          {/each}
          {#each systems.filter(id => !supported.some(entry => entry.id === id)) as id (id)}
            <label><input type="checkbox" value={id} bind:group={systems}>{systemName(id)} (saved)</label>
          {/each}
          {#if !supported.length && !systems.length}<small>No supported systems configured.</small>{/if}
        </div>
      </fieldset>
      {@render origin('platforms', 'Supported Systems')}
      <div class="metadata">
        <div>
          <label>Supported Languages <textarea name="supportedLanguages" value={game.supportedLanguages ?? ''} rows="3"
            maxlength="12000" disabled={restoring.includes('supportedLanguages')}></textarea></label>
          {@render origin('supportedLanguages', 'Supported Languages')}
        </div>
        <div>
          <label>Controller Support
            <select name="controllerSupport" value={game.controllerSupport ?? ''} disabled={restoring.includes('controllerSupport')}>
              <option value="">Unspecified</option>
              <option value="full">Full</option>
              <option value="partial">Partial</option>
              {#if game.controllerSupport && !['full', 'partial'].includes(game.controllerSupport)}
                <option value={game.controllerSupport}>{game.controllerSupport}</option>
              {/if}
            </select>
          </label>
          {@render origin('controllerSupport', 'Controller Support')}
        </div>
      </div>
      {#each requirements as [key, id]}
        <div>
          <fieldset class="metadata" disabled={restoring.includes(key)}>
            <label>{systemName(id)} Minimum <textarea name={key + '-minimum'} value={game[key]?.minimum ?? ''}
              rows="3" maxlength="12000"></textarea></label>
            <label>{systemName(id)} Recommended <textarea name={key + '-recommended'} value={game[key]?.recommended ?? ''}
              rows="3" maxlength="12000"></textarea></label>
          </fieldset>
          {@render origin(key, systemName(id) + ' Requirements')}
        </div>
      {/each}
    </details>

    <details use:initiallyOpen={focus === 'stores'}>
      <summary bind:this={storeSummary}>Store Links</summary>
      {#if editor.igdbEnabled && game.igdbId}
        <AvailabilityRefresh gameId={game.id} {dirty} {busy} onrefreshed={() => refresh('stores')} />
      {/if}
      <StoreLinks {editor} {busy} bind:stores {preview} resetting={restoring.includes('storefronts')}
        onchange={change} onrestore={() => restore('storefronts')} />
    </details>
    <details>
      <summary>Artwork</summary>
      <ArtworkPicker {editor} bind:header bind:portrait bind:uploading onchange={change} />
    </details>
    {#if named.length}
      <details>
        <summary>Named Owners</summary>
        <div class="control-stack owner-links">
          <p class="muted">Select an owner to remove their name and playtime from this edition when you save.</p>
          {#each named as owner}
            <label><input type="checkbox" bind:group={removed} value={owner.name}>
              Remove {owner.name}{owner.playtimeMinutes != null ? ` · ${owner.playtimeMinutes} min` : ''}
            </label>
          {/each}
        </div>
      </details>
    {/if}
    <details>
      <summary>Additional Owners</summary>
      <div class="control-stack owner-links">
        <p class="muted">Add one row per account and platform. Imported copies stay linked.</p>
        {#if accountError}
          <p class="error" role="alert">{accountError} <button type="button" onclick={loadAccounts}>Retry</button></p>
        {:else if !rawOwners}
          <p class="muted" role="status">Loading Steam accounts…</p>
        {/if}
        {#each links as link, i (link.key)}
          <div class="owner-row">
            <label>Owner {i + 1}
              <select required bind:value={link.steamId} aria-describedby={link.steamId ? `account-${link.key}` : undefined}>
                <option value="">Choose an Account</option>
                {#if link.steamId && !accounts.some(account => account.steamId === link.steamId)}
                  <option value={link.steamId}>{link.steamId}</option>
                {/if}
                {#each accounts as account (account.steamId)}
                  <option value={account.steamId}>
                    {account.nickname || account.username} (…{account.steamId.slice(-6)}){account.primarySteamId ? ' · Alt' : ''}
                  </option>
                {/each}
              </select>
            </label>
            <PlatformField role="copy" label={'Ownership Platform ' + (i + 1)} required bind:value={link.platform} />
            <button type="button" class="danger" aria-label={`Remove Owner ${i + 1}`}
              onclick={() => { links = links.filter(item => item.key !== link.key); change() }}>Remove</button>
            {#if link.steamId}
              {@const saved = game.ownerPlatforms?.[link.steamId]}
              <small class="muted" id={`account-${link.key}`}>
                Steam ID {link.steamId}{#if saved?.length}{' · '}Currently linked on {saved.join(', ')}{/if}
              </small>
            {/if}
          </div>
        {/each}
        {#if accounts.length}
          <div><button type="button" disabled={links.length >= 100}
            onclick={() => { links.push({ steamId: '', platform: '', key: nextKey++ }); change() }}>Add Owner</button></div>
        {:else if rawOwners}
          <p class="muted">No linked accounts are available. Check the accounts in Admin.</p>
        {/if}
      </div>
    </details>
  </fieldset>
</form>

<details use:initiallyOpen={focus === 'provider'}>
  <summary bind:this={providerSummary}>Provider Match</summary>
  <ProviderMatch {editor} {dirty} bind:busy onSaved={reload} onMatched={() => refresh('provider')} />
</details>
<details>
  <summary>Related Settings</summary>
  <nav aria-label="Related game settings" class="actions">
    <button type="button" disabled={busy} onclick={async () => {
      if (!dirty || await confirmDialog.ask('Discard the draft and open Party Play settings?')) onParty(game.id)
    }}>Edit Party Play</button>
    <a href="/admin?section=platforms" target="_blank" rel="noreferrer">Platforms &amp; Stores ↗</a>
    <a href="/admin?section=games&tool=matches" target="_blank" rel="noreferrer">Metadata Review ↗</a>
    <a href="/admin?section=games&tool=manage" target="_blank" rel="noreferrer">Manage Games ↗</a>
    <a href="/admin?section=games&tool=duplicates" target="_blank" rel="noreferrer">Merge Suggestions ↗</a>
    <a href="/admin?section=games&tool=history" target="_blank" rel="noreferrer">Merge History ↗</a>
  </nav>
</details>

<!-- The provider lookup has its own form. Keep the edition actions last and linked to the draft. -->
<footer class="control-stack">
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="actions">
    {#if conflict}
      <button type="button" disabled={busy} onclick={reload}>Discard My Changes and Reload</button>
    {:else}
      <button type="submit" form={formId} class="primary" disabled={busy || uploading}>{saving ? 'Saving…' : 'Save Changes'}</button>
    {/if}
    <button type="button" disabled={busy} onclick={onClose}>Cancel</button>
  </div>
</footer>

<style>
  fieldset { border: 0; margin: 0; padding: 0; min-inline-size: 0; max-height: none; overflow: visible; }
  legend { font-size: var(--text-subtitle); font-weight: 700; margin-bottom: .65rem; }
  p { margin: 0; }
  details > p { margin-block-end: .75rem; }
  .record { border-inline-start: .2rem solid var(--accent); padding-inline-start: .75rem; }
  .record small { display: block; overflow-wrap: anywhere; }
  .record span { white-space: nowrap; }
  .metadata { display: grid; grid-template-columns: minmax(0,1fr); gap: 1rem; margin-bottom: .65rem; }
  .metadata > *, details { min-inline-size: 0; }
  details { border-block-end: 1px solid var(--line); padding-block: .2rem; }
  form { border-block-start: 1px solid var(--line); padding-top: .65rem; }
  details[open] { padding-block-end: 1rem; }
  details summary { font-weight: 700; cursor: pointer; }
  .origin { display: flex; flex-wrap: wrap; align-items: baseline; gap: .25rem .65rem; margin-block: .35rem; }
  .origin button { padding: .2rem .45rem; font-size: var(--text-small); }
  .origin small { overflow-wrap: anywhere; max-block-size: 6rem; overflow: auto; }
  .origin .pending { color: var(--accent); }
  textarea, .owner-row select { width: 100%; }
  .owner-links { margin-block: .65rem; }
  .owner-row { display: grid; grid-template-columns: minmax(0, 1fr); gap: .5rem .75rem; align-items: end; }
  .owner-row + .owner-row { border-block-start: 1px solid var(--line); padding-block-start: .75rem; }
  .owner-row button { justify-self: start; }
  .owner-row small { grid-column: 1 / -1; overflow-wrap: anywhere; }
  @media (min-width: 48rem) {
    .metadata { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .owner-row { grid-template-columns: repeat(2, minmax(0, 1fr)) auto; }
  }
</style>
