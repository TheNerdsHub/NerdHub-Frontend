<script lang="ts">
  import { gameService, type Providers } from '#lib/game-service'
  import JobRunner from '#lib/ui/JobRunner.svelte'
  import AvailabilityRefresh from '#lib/ui/AvailabilityRefresh.svelte'
  import SyncFailures from './SyncFailures.svelte'
  import SteamIgdbMatch from './SteamIgdbMatch.svelte'

  let { providers }: { providers: Providers | null } = $props()
  let batchSize = $state(400)
</script>

  <section class="panel maintenance">
    <h2>Game Catalog Updates</h2>
    <section class="control-stack">
      <h3>IsThereAnyDeal</h3>
      <p>Match missing IDs using Steam or IGDB store listings. Games without a unique match stay unlinked.</p>
      <JobRunner title="ITAD" label="Backfill ITAD IDs" start={gameService.backfillItad} />
    </section>
    <section class="control-stack">
      <h3>Store Prices</h3>
      {#if providers && !providers.itadPrices}<small>Steam pricing is available. Add an IsThereAnyDeal API key for additional stores.</small>{/if}
      <label>Games per Batch
        <input type="number" min="1" max="500" value={batchSize} oninput={event => {
          batchSize = Math.min(500, Math.max(1, Math.trunc(Number(event.currentTarget.value)) || 1))
        }}>
      </label>
      <input type="range" aria-label="Games per Price Update Batch" min="1" max="500" bind:value={batchSize}>
      <JobRunner title="Pricing" label="Update Game Prices" start={() => gameService.startPriceUpdate(batchSize)}>
        {#snippet resultActions(operationId, result)}
          <SyncFailures {operationId} {result} kind="prices" />
        {/snippet}
      </JobRunner>
    </section>
    <section class="control-stack page-section">
      <h3>Game Details</h3>
      <JobRunner title="Manifests" label="Refresh All Game Details" start={() => gameService.startGameInfoUpdate()} />
    </section>
    <SteamIgdbMatch igdbEnabled={providers?.igdb} />
    <AvailabilityRefresh igdbEnabled={providers?.igdb} />
  </section>

<style>
  .maintenance { grid-column: 1 / -1; }
  .maintenance { display: grid; gap: 1rem; align-items: start; }
  .maintenance h2 { grid-column: 1 / -1; margin: 0; }
  .maintenance .page-section { margin: 0; }
  @media (min-width: 48rem) {
    .maintenance { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
</style>
