<script lang="ts">
  import { onMount } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { catalogChanged } from '#lib/catalog'
  import { libraryAppIds } from '#lib/jobs'
  import { gameService, type UserMapping } from '#lib/services'
  import JobRunner from '#lib/ui/JobRunner.svelte'
  import SyncFailures from './SyncFailures.svelte'
  import OwnerActions from '#lib/ui/OwnerActions.svelte'

  let { enabled }: { enabled: boolean } = $props()
  let editing = $state(false)
  const columns = [
    ['nickname', 'Nickname'], ['username', 'Username'],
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
  const sorted = $derived([...mappings].sort((a, b) => {
    const key = (row: UserMapping) => sortBy === 'nickname' ? row.nickname || row.username : row[sortBy] ?? ''
    const comparison = key(a).localeCompare(key(b))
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
      editing = false
      catalogChanged()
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
    editing = true
    mappingForm = { ...item }
    mappingFormElement.scrollIntoView({ block: 'start' })
    mappingFormElement.querySelector('input')?.focus({ preventScroll: true })
  }
</script>

<div class="accounts">
  <section class="panel users">
    <div class="section-heading"><h2>Linked Accounts ({mappings.length})</h2></div>
    <div class="actions">
      <button onclick={selectAll}>Select All</button>
      {#if selected.size > 0}
        <button onclick={() => selected.clear()}>Clear All</button>
        <button onclick={() => { steamIds = [...selected].join(', '); document.getElementById('steam-sync-ids')?.focus() }}>
          Use {selected.size} Selected {selected.size === 1 ? 'Account' : 'Accounts'} for Library Update
        </button>
      {/if}
    </div>
    {#if loadError}<p class="error" role="alert">{loadError}</p><button onclick={() => void reload()}>Reload Accounts</button>{/if}
    <div class="table-wrap responsive-table"><table>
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
          <tr><td colspan="4">Loading accounts…</td></tr>
        {:else if !sorted.length}
          <tr><td colspan="4">No linked accounts.</td></tr>
        {:else}
          {#each sorted as item (item.steamId)}
            <tr>
              <td data-label="Select"><input type="checkbox" aria-label={`Select ${item.nickname || item.username}`}
                checked={selected.has(item.steamId)} onchange={event => select(item.steamId, event.currentTarget.checked)}></td>
              {#each columns as [key, label]}
                <td data-label={label} class:no-nickname={key === 'nickname' && !item.nickname}>{item[key] || '—'}</td>
              {/each}
              <td>
                <div class="actions">
                  <button type="button" aria-label={`Edit ${item.nickname || item.username}`} onclick={() => edit(item)}>Edit</button>
                  <OwnerActions steamId={item.steamId} name={item.nickname || item.username} user={item} />
                </div>
                <details>
                  <summary>Account IDs</summary>
                  <small>Steam · {item.steamId}</small>
                  {#if item.discordId}<br><small>Discord · {item.discordId}</small>{/if}
                </details>
              </td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table></div>
  </section>
  <section class="panel">
    <h2>{editing ? 'Edit Linked Account' : 'Add Linked Account'}</h2>
    <p class="muted">Enter a Steam ID to add an account or update its details.</p>
    <form class="control-stack" bind:this={mappingFormElement} onsubmit={save}>
      <label>Steam ID <input required readonly={editing} bind:value={mappingForm.steamId}></label>
      <label>Username <input required bind:value={mappingForm.username}></label>
      <label>Nickname (Optional) <input bind:value={mappingForm.nickname}></label>
      <label>Discord ID (Optional) <input bind:value={mappingForm.discordId}></label>
      {#if editing}<button type="button" disabled={submitting} onclick={() => { mappingForm = empty(); editing = false; submitError = '' }}>Cancel</button>{/if}
      <button type="submit" class="primary" disabled={submitting}>{submitting ? 'Saving…' : 'Save Account'}</button>
    </form>
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if submitError}<p class="error" role="alert">{submitError}</p>{/if}
  </section>
  <section class="panel control-stack">
    <h2>Update Owned Games</h2>
    <label>Steam IDs (Comma Separated)
      <textarea id="steam-sync-ids" rows="3" bind:value={steamIds}></textarea>
    </label>
    <label>App IDs (Optional, Comma Separated)
      <input placeholder="Leave blank to update full libraries" bind:value={appIds}>
    </label>
    {#if !enabled}<small>A Steam Web API key is required to sync libraries.</small>{/if}
    <JobRunner disabled={!enabled} title="Sync" label="Update Libraries" start={startSync}>
      {#snippet resultActions(operationId, result)}
        <SyncFailures {operationId} {result} />
      {/snippet}
    </JobRunner>
    <a href="/admin?section=imports&tool=changes">Review Library Changes</a>
  </section>

</div>
<style>
  .accounts { display: grid; gap: 1rem; align-items: start; }
  .users { grid-row: span 2; }
  .users > .section-heading { margin-bottom: .8rem; }
  @container (max-width: 46rem) {
    .accounts tbody tr { display: grid; grid-template-columns: 2rem minmax(0, 1fr); }
    .accounts tbody td { grid-column: 2; padding-block: .15rem; }
    .accounts tbody td:first-child { grid-column: 1; grid-row: 1 / span 2; align-self: center; }
    .accounts tbody td:nth-child(2) { font-weight: 650; }
    .accounts tbody td:nth-child(3) { color: var(--muted); font-size: var(--text-small); }
    .accounts tbody td.no-nickname { display: none; }
    .accounts tbody td.no-nickname + td { font-weight: 650; color: var(--ink); font-size: var(--text-body); }
    .accounts tbody td:last-child { margin-top: .35rem; }
    .accounts tbody td[data-label]::before { display: none; }
  }
  details { margin-top: .5rem; }
  summary { color: var(--muted); font-size: var(--text-small); }
  .accounts td { vertical-align: middle; }
  .accounts th:first-child { width: 5.25rem; white-space: nowrap; }
  @container (width > 46rem) {
    .accounts th:last-child, .accounts td:last-child:not([colspan]) { text-align: end; }
    .accounts td:last-child .actions { justify-content: end; }
  }
  @media (min-width: 66rem) {
    .accounts { grid-template-columns: minmax(0, 1fr) minmax(20rem, 30%); }
    .users > .table-wrap { max-height: 65vh; }
  }
</style>
