<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { invalidate } from '$app/navigation'
  import { HttpError } from '#lib/api'
  import { catalogChanged } from '#lib/catalog'
  import { gameService, type GameDetails, type GameDetailsEdit, type UserMapping } from '#lib/game-service'

  let { game: current, owners, onClose }: { game: GameDetails; owners: UserMapping[]; onClose: () => void } = $props()
  // Keep this draft and its revision together across background refreshes.
  const game = untrack(() => current)
  const fields = ['name', 'platformName', 'shortDescription', 'notes'] as const
  let saving = $state(false)
  let error = $state('')
  let rawOwners = $state<UserMapping[]>()
  let accountError = $state('')
  const revision = untrack(() => game.editRevision)
  const named = untrack(() => game.editableManualOwners ?? game.manualOwners ?? [])
  let removed = $state<string[]>([])
  let conflict = $state(false)
  let nextKey = 0
  let links = $state(untrack(() => (game.ownerLinks ?? []).map(link => ({ ...link, key: nextKey++ }))))
  const accounts = $derived([...(rawOwners ?? owners)].sort((a, b) =>
    (a.nickname || a.username).localeCompare(b.nickname || b.username)))
  const platforms = $derived([...new Set([
    'Steam', 'Epic Games Store', 'GOG', 'Xbox', 'PlayStation', 'Nintendo Switch', 'Microsoft Store',
    'itch.io', 'EA app', 'Ubisoft Connect', ...(game.storefronts ?? []).map(store => store.name),
    ...Object.values(game.ownerPlatforms ?? {}).flat(),
  ])])

  async function loadAccounts() {
    accountError = ''
    try { rawOwners = await gameService.getSteamMappings() }
    catch { accountError = 'Could not load all Steam accounts.' }
  }
  onMount(() => { void loadAccounts() })

  async function save(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (saving || !game.id) return
    const form = new FormData(event.currentTarget)
    const changes: GameDetailsEdit = Object.fromEntries(fields.flatMap(field => {
      const value = String(form.get(field) ?? '').replace(/\r\n/g, '\n').trim()
      return value === (game[field] ?? '').replace(/\r\n/g, '\n').trim() ? [] : [[field, value]]
    }))
    const aliases = String(form.get('searchAliases') ?? '').split(/\r?\n/).map(alias => alias.trim()).filter(Boolean)
    const seen = new Set<string>()
    const unique = aliases.filter(alias => {
      const key = alias.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    if (JSON.stringify(unique) !== JSON.stringify(game.searchAliases ?? [])) changes.searchAliases = unique
    const ownerLinks = links.map(({ steamId, platform }) => ({ steamId, platform: platform.trim() }))
    const original = game.ownerLinks ?? []
    if (ownerLinks.length !== original.length || ownerLinks.some((link, i) =>
      link.steamId !== original[i].steamId || link.platform !== original[i].platform)) {
      changes.ownerLinks = ownerLinks
    }
    if (removed.length) changes.removeNamedOwners = removed
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    saving = true
    error = ''
    try {
      await gameService.editDetails(game.id, changes, revision)
      catalogChanged()
      await invalidate('nerdhub:game-details')
      onClose()
    } catch (failure) {
      conflict = failure instanceof HttpError && failure.status === 409
      error = failure instanceof Error ? failure.message : 'Could not save game details.'
    } finally {
      saving = false
    }
  }
</script>

<section class="panel" aria-label="Edit Game Details">
  <form onsubmit={save}>
    <fieldset class="control-stack" disabled={saving}>
      <legend>Edit Game Details</legend>
      <div class="control-stack metadata">
        <label>Game Title <input name="name" value={game.name} required maxlength="200"></label>
        <div>
          <label for="searchAliases">Search Aliases</label>
          <textarea id="searchAliases" name="searchAliases" rows="2" maxlength="6431" aria-describedby="alias-help"
            value={(game.searchAliases ?? []).join('\n')}></textarea>
          <small id="alias-help">One alternate name or abbreviation per line. Up to 32, with 200 characters each.</small>
        </div>
        <label>Platform <input name="platformName" value={game.platformName ?? ''} maxlength="80"></label>
        <label>Summary <textarea name="shortDescription" value={game.shortDescription ?? ''} rows="5" maxlength="4000"></textarea></label>
        <label>Game Notes
          <textarea name="notes" value={game.notes ?? ''} rows="5" maxlength="12000"
            placeholder="Recommended settings, emulator or recomp setup, and required mods"></textarea>
        </label>
      </div>
      {#if named.length}
        <fieldset class="control-stack owner-links">
          <legend>Named Owners</legend>
          <p class="muted">Select an owner to remove their name and playtime from this edition when you save.</p>
          {#each named as owner}
            <label><input type="checkbox" bind:group={removed} value={owner.name}>
              Remove {owner.name}{owner.playtimeMinutes != null ? ` · ${owner.playtimeMinutes} min` : ''}
            </label>
          {/each}
        </fieldset>
      {/if}
      <fieldset class="control-stack owner-links">
        <legend>Additional Owners</legend>
        <p class="muted">Add one row per account and platform. Imported copies stay linked.</p>
        {#if accountError}
          <p class="error" role="alert">{accountError} <button type="button" onclick={loadAccounts}>Retry</button></p>
        {:else if !rawOwners}
          <p class="muted" role="status">Loading Steam accounts…</p>
        {/if}
        <datalist id="ownership-platforms">
          {#each platforms as platform}<option value={platform}></option>{/each}
        </datalist>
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
            <label>Ownership Platform {i + 1}
              <input required maxlength="80" list="ownership-platforms" placeholder="Steam, Epic Games Store, GOG…" bind:value={link.platform}>
            </label>
            <button type="button" class="danger" aria-label={`Remove Owner ${i + 1}`}
              onclick={() => { links = links.filter(item => item.key !== link.key) }}>Remove</button>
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
            onclick={() => links.push({ steamId: '', platform: '', key: nextKey++ })}>Add Owner</button></div>
        {:else if rawOwners}
          <p class="muted">No linked accounts are available. Check the accounts in Admin.</p>
        {/if}
      </fieldset>
      <div class="actions">
        <button type="submit" class="primary" disabled={conflict}>{saving ? 'Saving…' : 'Save Changes'}</button>
        <button type="button" onclick={onClose}>Cancel</button>
      </div>
    </fieldset>
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if conflict}
    <button onclick={async () => {
      catalogChanged()
      await invalidate('nerdhub:game-details')
      onClose()
    }}>Discard My Changes and Reload</button>
  {/if}
</section>

<style>
  fieldset { border: 0; margin: 0; padding: 0; min-inline-size: 0; max-height: none; overflow: visible; }
  legend { font-size: var(--text-subtitle); font-weight: 700; margin-bottom: .65rem; }
  .owner-links { margin-block: .65rem; }
  .owner-links p { margin: 0; }
  .owner-row { display: grid; grid-template-columns: minmax(0, 1fr); gap: .5rem .75rem; align-items: end; }
  .owner-row + .owner-row { border-block-start: 1px solid var(--line); padding-block-start: .75rem; }
  .owner-row button { justify-self: start; }
  .owner-row small { grid-column: 1 / -1; overflow-wrap: anywhere; }
  .owner-row select, .owner-row input { width: 100%; }
  @media (min-width: 48rem) {
    .metadata { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .owner-row { grid-template-columns: repeat(2, minmax(0, 1fr)) auto; }
  }
</style>
