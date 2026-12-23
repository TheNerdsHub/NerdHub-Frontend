<script lang="ts">
  import { onMount } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { invalidateReads } from '#lib/catalog'
  import { libraryAppIds } from '#lib/jobs'
  import { gameService, type UserMapping } from '#lib/services'
  import JobRunner from '#lib/ui/JobRunner.svelte'
  import SyncFailures from './SyncFailures.svelte'
  import Blacklist from './Blacklist.svelte'
  import ManualGame from './ManualGame.svelte'
  import PlayniteImport from './PlayniteImport.svelte'
  import UnlinkedGames from './UnlinkedGames.svelte'
  import MergeSuggestions from './MergeSuggestions.svelte'
  import ScheduledTasks from './ScheduledTasks.svelte'
  let blacklist: Blacklist
  import OwnerActions from '#lib/ui/OwnerActions.svelte'

  const columns = [
    ['nickname', 'Nickname'], ['steamId', 'Steam ID'], ['discordId', 'Discord ID'], ['username', 'Username'],
  ] as const satisfies readonly [keyof UserMapping, string][]
  const empty = (): UserMapping => ({ steamId: '', username: '', nickname: '', discordId: '' })
  let mappingForm = $state(empty())
  let mappingFormElement: HTMLFormElement
  let mappings = $state<UserMapping[]>([])
  let selected = new SvelteSet<string>()
  let sortBy = $state<keyof UserMapping>('nickname')
  let descending = $state(false)
  let mappingsLoading = $state(true)
  let loadError = $state('')
  let submitting = $state(false)
  let notice = $state('')
  let submitError = $state('')
  let steamIds = $state('')
  let appIds = $state('')
  let catalogRevision = $state(0)
  let mergeRevision = $state(0)
  const catalogChanged = () => { catalogRevision++ }
  let batchSize = $state(400)
  const sorted = $derived([...mappings].sort((a, b) => {
    const comparison = (a[sortBy] ?? '').localeCompare(b[sortBy] ?? '')
    return descending ? -comparison : comparison
  }))

  async function reload() {
    mappingsLoading = true
    loadError = ''
    try { mappings = await gameService.getUserMappings() }
    catch (error) { loadError = error instanceof Error ? error.message : 'Could not load linked accounts.' }
    finally { mappingsLoading = false }
  }
  onMount(() => { void reload() })

  async function save(event: SubmitEvent) {
    event.preventDefault()
    submitting = true
    submitError = ''
    notice = ''
    try {
      await gameService.addOrUpdateUserMapping(mappingForm)
      mappingForm = empty()
      invalidateReads('/api/catalog/owners', '/api/catalog/filters')
      notice = 'Account saved.'
      await reload()
    } catch (error) {
      submitError = error instanceof Error ? error.message : 'Could not save the account.'
    } finally { submitting = false }
  }
  function select(steamId: string, checked: boolean) {
    if (checked) selected.add(steamId)
    else selected.delete(steamId)
  }
  function selectAll() {
    if (mappings.every(item => selected.has(item.steamId))) selected.clear()
    else for (const item of mappings) selected.add(item.steamId)
  }
  function sort(key: keyof UserMapping) {
    descending = sortBy === key ? !descending : false
    sortBy = key
  }
  async function startSync() {
    if (!steamIds.trim()) throw new Error('Enter at least one Steam ID.')
    return gameService.startUpdate(steamIds, false, libraryAppIds(appIds))
  }
  function edit(item: UserMapping) {
    mappingForm = { ...item }
    mappingFormElement.scrollIntoView({ block: 'start' })
    mappingFormElement.querySelector('input')?.focus({ preventScroll: true })
  }
</script>

<h1>Admin Dashboard</h1>
<div class="dashboard-grid">
  <ManualGame {mappings} onSaved={catalogChanged} />
  <section class="panel">
    <h2>Manage Linked Accounts</h2>
    <p class="muted">Enter a Steam ID to add an account or update its details.</p>
    <form class="control-stack" bind:this={mappingFormElement} onsubmit={save}>
      <label>Steam ID <input required bind:value={mappingForm.steamId}></label>
      <label>Username <input required bind:value={mappingForm.username}></label>
      <label>Nickname (optional) <input bind:value={mappingForm.nickname}></label>
      <label>Discord ID (optional) <input bind:value={mappingForm.discordId}></label>
      <button type="submit" disabled={submitting}>{submitting ? 'Saving…' : 'Save account'}</button>
    </form>
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if submitError}<p class="error" role="alert">{submitError}</p>{/if}
  </section>
  <section class="panel control-stack">
    <h2>Update Owned Games</h2>
    <label>Steam IDs (comma separated)
      <textarea id="steam-sync-ids" rows="3" bind:value={steamIds}></textarea>
    </label>
    <label>App IDs (optional, comma separated)
      <input placeholder="Leave blank to update full libraries" bind:value={appIds}>
    </label>
    <JobRunner title="Sync" label="Update libraries" start={startSync}>
      {#snippet resultActions(operationId, result)}
        <SyncFailures {operationId} {result} onAdded={() => blacklist.reload()} />
      {/snippet}
    </JobRunner>
  </section>

  <PlayniteImport {mappings} onImported={catalogChanged} />
  <UnlinkedGames refresh={catalogRevision + mergeRevision} onChanged={catalogChanged}
    onBlacklisted={() => blacklist.reloadManual()}
    onSteamBlacklisted={() => { catalogChanged(); void blacklist.reload() }} />
  <MergeSuggestions refresh={catalogRevision} onMerged={() => { mergeRevision++ }} />

  <section class="panel maintenance">
    <h2>Game Catalog Updates</h2>
    <section class="control-stack">
      <h3>IsThereAnyDeal</h3>
      <p>Match missing IDs using Steam or IGDB store listings. Games without a unique match stay unlinked.</p>
      <JobRunner title="ITAD" label="Backfill ITAD IDs" start={gameService.backfillItad}>
        {#snippet resultActions(_, result)}
          {#if typeof result.checked === 'number'}
            <p>{result.checked} checked · {result.matched} linked · {result.unmatched} unmatched · {result.skipped} skipped · {result.failed} failed</p>
          {/if}
        {/snippet}
      </JobRunner>
    </section>
    <section class="control-stack">
      <h3>Store Prices</h3>
      <label>Games per batch
        <input type="number" min="1" max="500" value={batchSize} oninput={event => {
          batchSize = Math.min(500, Math.max(1, Math.trunc(Number(event.currentTarget.value)) || 1))
        }}>
      </label>
      <input type="range" aria-label="Games per price update batch" min="1" max="500" bind:value={batchSize}>
      <JobRunner title="Pricing" label="Update game prices" start={() => gameService.startPriceUpdate(batchSize)}>
        {#snippet resultActions(operationId, result)}
          <SyncFailures {operationId} {result} kind="prices" onAdded={() => blacklist.reload()} />
        {/snippet}
      </JobRunner>
    </section>
    <section class="control-stack page-section">
      <h3>Game Details</h3>
      <JobRunner title="Manifests" label="Refresh all game details" start={() => gameService.startGameInfoUpdate()} />
    </section>
  </section>

  <ScheduledTasks {mappings} />

  <Blacklist bind:this={blacklist} onGameRenamed={catalogChanged} />

  <section class="panel users">
    <div class="section-heading"><h2>Linked Accounts ({mappings.length})</h2></div>
    <div class="actions">
      <button onclick={selectAll}>Select All</button>
      {#if selected.size > 0}
        <button onclick={() => selected.clear()}>Clear All</button>
        <button onclick={() => { steamIds = [...selected].join(', '); document.getElementById('steam-sync-ids')?.focus() }}>
          Use {selected.size} selected {selected.size === 1 ? 'account' : 'accounts'} for library update
        </button>
      {/if}
    </div>
    {#if loadError}<p class="error" role="alert">{loadError}</p><button onclick={() => void reload()}>Reload accounts</button>{/if}
    <div class="table-wrap"><table>
      <thead><tr>
        <th scope="col">Select</th>
        {#each columns as [key, label]}
          <th scope="col" aria-sort={sortBy === key ? (descending ? 'descending' : 'ascending') : 'none'}>
            <button type="button" class="text-button" onclick={() => sort(key)}>{label}</button>
          </th>
        {/each}
        <th scope="col">Actions</th>
      </tr></thead>
      <tbody>
        {#if mappingsLoading}
          <tr><td colspan="6">Loading accounts…</td></tr>
        {:else if !sorted.length}
          <tr><td colspan="6">No linked accounts.</td></tr>
        {:else}
          {#each sorted as item (item.steamId)}
            <tr>
              <td><input type="checkbox" aria-label={`Select ${item.nickname || item.username}`}
                checked={selected.has(item.steamId)} onchange={event => select(item.steamId, event.currentTarget.checked)}></td>
              {#each columns as [key]}<td>{item[key] || '—'}</td>{/each}
              <td><OwnerActions steamId={item.steamId} name={item.nickname || item.username} user={item} edit={() => edit(item)} /></td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table></div>
  </section>
</div>

<style>
  .users, .maintenance { grid-column: 1 / -1; }
  .maintenance { display: grid; gap: 1rem; align-items: start; }
  .maintenance h2 { grid-column: 1 / -1; margin: 0; }
  .maintenance .page-section { margin: 0; }
  @media (min-width: 48rem) {
    .maintenance { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
</style>
