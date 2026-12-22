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
  let libraryImportRevision = $state(0)
  let batchSize = $state(400)
  const sorted = $derived([...mappings].sort((a, b) => {
    const comparison = (a[sortBy] ?? '').localeCompare(b[sortBy] ?? '')
    return descending ? -comparison : comparison
  }))

  async function reload() {
    mappingsLoading = true
    loadError = ''
    try { mappings = await gameService.getUserMappings() }
    catch (error) { loadError = error instanceof Error ? error.message : 'Could not load mappings.' }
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
      notice = 'User mapping updated.'
      await reload()
    } catch (error) {
      submitError = error instanceof Error ? error.message : 'User mapping could not be saved.'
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

<h1>Admin Console</h1>
<div class="dashboard-grid">
  <ManualGame {mappings} />
  <section class="panel">
    <h2>Linked Accounts</h2>
    <p class="muted">Add a Steam user or update an existing mapping by Steam ID.</p>
    <form class="control-stack" bind:this={mappingFormElement} onsubmit={save}>
      <label>Steam ID <input placeholder="Steam ID *" required bind:value={mappingForm.steamId}></label>
      <label>Username <input placeholder="Username *" required bind:value={mappingForm.username}></label>
      <label>Nickname <input placeholder="Nickname (optional)" bind:value={mappingForm.nickname}></label>
      <label>Discord ID <input placeholder="Discord ID (optional)" bind:value={mappingForm.discordId}></label>
      <button type="submit" disabled={submitting}>{submitting ? 'Saving…' : 'Save mapping'}</button>
    </form>
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if submitError}<p class="error" role="alert">{submitError}</p>{/if}
  </section>
  <section class="panel control-stack">
    <h2>Sync Libraries</h2>
    <label>Steam IDs
      <textarea id="steam-sync-ids" placeholder="Steam IDs (comma separated)" rows="3" bind:value={steamIds}></textarea>
    </label>
    <label>App IDs to update
      <input placeholder="App IDs to update (optional, comma separated)" bind:value={appIds}>
    </label>
    <JobRunner title="Sync" label="Sync libraries" start={startSync}>
      {#snippet resultActions(operationId, result)}
        <SyncFailures {operationId} {result} onAdded={() => blacklist.reload()} />
      {/snippet}
    </JobRunner>
  </section>

  <PlayniteImport {mappings} onImported={() => { libraryImportRevision++ }} />
  <MergeSuggestions refresh={libraryImportRevision} />

  <section class="panel maintenance">
    <h2>Catalog Maintenance</h2>
    <section class="control-stack">
      <h3>Steam Prices</h3>
      <label>Batch Size
        <input type="number" min="1" max="500" value={batchSize} oninput={event => {
          batchSize = Math.min(500, Math.max(1, Math.trunc(Number(event.currentTarget.value)) || 1))
        }}>
      </label>
      <input type="range" aria-label="Pricing batch size" min="1" max="500" bind:value={batchSize}>
      <JobRunner title="Pricing" label="Update prices" start={() => gameService.startPriceUpdate(batchSize)}>
        {#snippet resultActions(operationId, result)}
          <SyncFailures {operationId} {result} pricing onAdded={() => blacklist.reload()} />
        {/snippet}
      </JobRunner>
    </section>
    <section class="control-stack page-section">
      <h3>Game Details</h3>
      <JobRunner title="Manifests" label="Refresh all game details" start={() => gameService.startGameInfoUpdate()} />
    </section>
  </section>

  <ScheduledTasks {mappings} />

  <Blacklist bind:this={blacklist} />

  <section class="panel users">
    <div class="section-heading"><h2>Registered Users ({mappings.length})</h2></div>
    <div class="actions">
      <button onclick={selectAll}>Select All</button>
      {#if selected.size > 0}
        <button onclick={() => selected.clear()}>Clear All</button>
        <button onclick={() => { steamIds = [...selected].join(', '); document.getElementById('steam-sync-ids')?.focus() }}>
          Use {selected.size} selected {selected.size === 1 ? 'user' : 'users'} for sync
        </button>
      {/if}
    </div>
    {#if loadError}<p class="error" role="alert">{loadError}</p><button onclick={() => void reload()}>Retry mappings</button>{/if}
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
          <tr><td colspan="6">Loading mappings…</td></tr>
        {:else if !sorted.length}
          <tr><td colspan="6">No users found.</td></tr>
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
