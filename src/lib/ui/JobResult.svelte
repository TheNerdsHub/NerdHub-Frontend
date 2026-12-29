<script lang="ts">
  import type { Snippet } from 'svelte'
  import { availabilityChanges, steamIgdbChanges, steamIgdbReview, steamIgdbStatus } from '#lib/jobs'

  let { result, children }: { result: Record<string, unknown>; children?: Snippet } = $props()
  let expanded = $state(false)
  let visible = $state(10)
  const changes = $derived(availabilityChanges(result))
  const matches = $derived(steamIgdbChanges(result))
  const size = (value: unknown) => Array.isArray(value) ? value.length : 0
</script>

{#if typeof result.totalGamesCount === 'number'}
  <p>{result.totalGamesCount} {result.totalGamesCount === 1 ? 'game' : 'games'} · {result.updatedGamesCount} updated · {result.skippedGamesCount} skipped · {result.failedGamesCount} failed</p>
{:else if typeof result.checked === 'number'}
  {#if typeof result.matched === 'number'}
    <p>{result.checked} checked · {result.matched} linked · {result.unmatched} unmatched · {result.skipped} skipped · {result.failed} failed</p>
  {:else if typeof result.matches === 'number'}
    <p>{result.checked} checked · {result.ignored} ignored · {result.matches} with results · {result.failed} failed</p>
  {:else if matches.length}
    <details>
      <summary>Steam to IGDB Report ({matches.length})</summary>
      <ul>
        {#each matches.slice(0, visible) as match}
          <li>
            <a href={steamIgdbReview(match.gameId)}>{match.name || 'Untitled edition'}</a>
            · Steam {match.appId} · {steamIgdbStatus(match.status)}
            {#if match.igdbIds.length} · IGDB {match.igdbIds.join(', ')}{/if}
          </li>
        {/each}
      </ul>
      {#if visible < matches.length}
        <button type="button" onclick={() => visible += 10}>Show More Editions</button>
      {/if}
      {#if matches.length < result.checked}<small>This report shows {matches.length} of {result.checked} editions.</small>{/if}
    </details>
  {:else if typeof result.newStores === 'number' && changes.length}
    <details>
      <summary>Store Link Report ({changes.length})</summary>
      <ul>
        {#each changes.slice(0, visible) as change}
          <li>
            <a href={'/games/' + change.gameId}>{change.name || 'Untitled edition'}</a>
            {#if change.added.length} · Added {change.added.join(', ')}{/if}
            {#if change.issue} · {change.issue}{/if}
          </li>
        {/each}
      </ul>
      {#if visible < changes.length}
        <button type="button" onclick={() => visible += 10}>Show More Editions</button>
      {/if}
      {#if changes.length === 100}<small>This report lists up to 100 editions.</small>{/if}
    </details>
  {/if}
{:else if typeof result.synced === 'number'}
  <p>Wishlists · {result.synced} synced · {result.unavailable} unavailable · {result.failed} failed · {result.items} items</p>
{:else if typeof result.error === 'string'}
  <p class="error">{result.error}</p>
{/if}
{#if typeof result.attemptedWrites === 'number' && result.attemptedWrites > 0}
  <p class="muted">Steam writes · {result.confirmedWrites} of {result.attemptedWrites} confirmed · Conflicts · {size(result.conflictedAppIds)}</p>
{/if}
{#if typeof result.storeGamesChecked === 'number' && result.storeGamesChecked > 0}
  <p class="muted">Other stores · {result.storeConfirmedWrites} of {result.storeAttemptedWrites} writes confirmed · Conflicts · {result.storeConflicts}</p>
{/if}
{#if size(result.inaccessibleLibraries)}<p>Inaccessible libraries · {size(result.inaccessibleLibraries)}</p>{/if}
{#if size(result.emptyLibraries)}<p>Empty libraries · {size(result.emptyLibraries)}</p>{/if}
{#if size(result.partialLibraries)}<p>Incomplete libraries · {size(result.partialLibraries)}</p>{/if}
{#if size(result.failedLibraries)}<p>Failed libraries · {size(result.failedLibraries)}</p>{/if}
{#if !children && size(result.storeLookupFailures)}
  <p>Steam lookup failures eligible for blacklist review · {size(result.storeLookupFailures)}</p>
{/if}
{#if size(result.skippedDueToBlacklist)}<p>Excluded by the blacklist · {size(result.skippedDueToBlacklist)}</p>{/if}
{#if typeof result.storeBatchFailures === 'number' && result.storeBatchFailures > 0}
  <p>Storefront or US pricing batch failures · {result.storeBatchFailures}. Check the backend logs for details.</p>
{/if}
{#if typeof result.failedBatchCount === 'number' && result.failedBatchCount > 0}
  <p>Failed Steam price batches · {result.failedBatchCount}. Retry later or reduce the batch size.</p>
{/if}
{#if typeof result.failedWriteBatches === 'number' && result.failedWriteBatches > 0}
  <p>Steam batches missing a write acknowledgement · {result.failedWriteBatches}.</p>
{/if}
{@render children?.()}
<details bind:open={expanded}>
  <summary>Full Results</summary>
  {#if expanded}<pre>{JSON.stringify(result, null, 2)}</pre>{/if}
</details>
