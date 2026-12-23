<script lang="ts">
  import { gameService } from '#lib/services'
  import AppLinks from './AppLinks.svelte'

  let { operationId, result, onAdded, kind = 'libraries' }: {
    operationId: string
    result: Record<string, unknown>
    onAdded: () => void
    kind?: 'libraries' | 'prices' | 'metadata'
  } = $props()
  const storeLookup = $derived(kind !== 'libraries')
  const failures = $derived(storeLookup ? result.storeLookupFailures : result.failedToFetchGameDetails)
  const ids = $derived(Array.isArray(failures)
    ? [...new Set(failures.filter((id): id is number => Number.isInteger(id) && id > 0))]
    : [])
  const otherFailures = $derived(storeLookup && typeof result.failedGamesCount === 'number' ? result.failedGamesCount - ids.length : 0)
  let selected = $state<number[]>([])
  let reviewing = $state(false)
  let saving = $state(false)
  let notice = $state('')
  let error = $state('')

  async function save() {
    if (saving || !selected.length) return
    saving = true
    error = ''
    try {
      const { added, alreadyListed } = await gameService.blacklistUpdateFailures(operationId, selected)
      notice = `Added ${added} to the blacklist. ${alreadyListed} already listed.`
      reviewing = false
      onAdded()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not update the blacklist.'
    } finally { saving = false }
  }
</script>

{#if Array.isArray(result.inaccessibleLibraries) && result.inaccessibleLibraries.length}
  <p>Inaccessible libraries: {result.inaccessibleLibraries.length}</p>
{/if}
{#if Array.isArray(result.skippedDueToBlacklist) && result.skippedDueToBlacklist.length}
  <p>Skipped because of the blacklist: {result.skippedDueToBlacklist.length}</p>
{/if}
{#if kind === 'prices' && typeof result.storeBatchFailures === 'number' && result.storeBatchFailures > 0}
  <p>Storefront discovery or US pricing failed for {result.storeBatchFailures} batches. Check the backend logs for details.</p>
{/if}
{#if kind === 'prices' && typeof result.failedBatchCount === 'number' && result.failedBatchCount > 0}
  <p>Failed price batches: {result.failedBatchCount}. Retry later or reduce the batch size.</p>
{/if}
{#if otherFailures > 0}
  {#if !Array.isArray(failures)}
    <p>This older result has no store failure details. Run the update again to review failed lookups.</p>
  {:else}
    <p>{kind === 'prices' ? 'Price checks' : 'Metadata refreshes'} without a confirmed store lookup failure: {otherFailures}. Retry these before blacklisting.</p>
  {/if}
{/if}
{#if ids.length}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if !reviewing}
    <button onclick={() => { selected = storeLookup ? [] : [...ids]; reviewing = true; error = ''; notice = '' }}>
      {storeLookup ? 'Review Steam lookup failures' : 'Review failed App IDs'} ({ids.length})
    </button>
  {:else}
    <p>Steam lookups can fail temporarily. Check the store links before selecting games. Future library syncs, game detail refreshes and price updates will skip blacklisted games.</p>
    <fieldset disabled={saving}>
      <legend>Failed App IDs</legend>
      <button type="button" onclick={() => selected = selected.length === ids.length ? [] : [...ids]}>
        {selected.length === ids.length ? 'Deselect all' : 'Select all'}
      </button>
      <div class="ids">
        {#each ids as id (id)}
          <div><label><input type="checkbox" value={id} bind:group={selected}> {id}</label><AppLinks {id} /></div>
        {/each}
      </div>
    </fieldset>
    <div class="actions">
      <button class="primary" disabled={saving || !selected.length} onclick={save}>
        {saving ? 'Saving…' : `Add ${selected.length} to blacklist`}
      </button>
      <button disabled={saving} onclick={() => reviewing = false}>Cancel</button>
    </div>
    {#if error}<p role="alert" class="error">{error}</p>{/if}
  {/if}
{/if}

<style>
  .ids { display: grid; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); gap: .75rem; margin-block: .5rem; }
  .ids label { display: flex; align-items: center; gap: .35rem; padding: .45rem; cursor: pointer; }
  .actions { margin-block: .75rem; }
</style>
