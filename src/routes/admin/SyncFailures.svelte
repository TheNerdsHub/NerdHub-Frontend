<script lang="ts">
  import { gameService } from '#lib/services'
  import AppLinks from './AppLinks.svelte'

  let { operationId, result, onAdded }: { operationId: string; result: Record<string, unknown>; onAdded: () => void } = $props()
  const ids = $derived(Array.isArray(result.failedToFetchGameDetails)
    ? [...new Set(result.failedToFetchGameDetails.filter((id): id is number => Number.isInteger(id) && id > 0))]
    : [])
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
      const { added, alreadyListed } = await gameService.blacklistSyncFailures(operationId, selected)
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
{#if ids.length}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if !reviewing}
    <button onclick={() => { selected = [...ids]; reviewing = true; error = ''; notice = '' }}>
      Review failed App IDs ({ids.length})
    </button>
  {:else}
    <p>Steam lookups can fail temporarily. Blacklisted games will be skipped in future library syncs and game detail updates. Price updates are unaffected.</p>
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
