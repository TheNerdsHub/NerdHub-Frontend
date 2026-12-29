<script lang="ts">
  import { gameService } from '#lib/game-service'
  import { availabilityTarget, type AvailabilityScope, type JobProgress } from '#lib/jobs'
  import AvailabilityTarget from './AvailabilityTarget.svelte'
  import JobRunner from './JobRunner.svelte'

  let { gameId, dirty = false, busy = false, igdbEnabled, onrefreshed }: {
    gameId?: string; dirty?: boolean; busy?: boolean; igdbEnabled?: boolean; onrefreshed?: () => void
  } = $props()

  let scope = $state<AvailabilityScope>('all')
  let editionId = $state('')
  let runner = $state<{ isRunning: () => boolean }>()
  let changedDuringRefresh = $state(false)
  let started = ''
  const target = $derived(gameId !== undefined ? availabilityTarget('edition', gameId) : availabilityTarget(scope, editionId))

  async function start() {
    if (dirty || busy || !target) throw new Error('Check the selected edition before refreshing.')
    changedDuringRefresh = false
    const job = await gameService.refreshAvailability(target)
    started = job.operationId
    return job
  }

  function completed(id: string, progress: JobProgress) {
    // JobRunner may resume a previous run. Only refresh an editor that requested this job.
    if (!progress.result?.updated) return
    if (!gameId) return onrefreshed?.()
    if (id !== started || progress.phase !== 'Completed') return
    if (dirty || busy) changedDuringRefresh = true
    else onrefreshed?.()
  }
</script>

<section aria-label="Platform and storefront availability" class:catalog={!gameId}>
  {#if !gameId}
    <h3>Platform &amp; Storefront Availability</h3>
    <p class="muted">Refresh platforms and store links from IGDB. Manual links and hidden stores stay in place.</p>
  {/if}
  {#if igdbEnabled === false}
    <small>Configure IGDB to refresh availability automatically.</small>
  {:else}
    {#if gameId === undefined}
      <AvailabilityTarget bind:scope bind:editionId disabled={busy || runner?.isRunning()} />
    {/if}
    <JobRunner bind:this={runner}
      title={gameId ? 'Availability for ' + gameId : 'Availability'}
      label={gameId ? 'Refresh This Edition' : 'Refresh Platform & Storefront Availability'}
      disabled={!target || busy || dirty} {start} onComplete={completed} />
    {#if changedDuringRefresh}
      <small role="status">Availability refreshed. Your draft is still open. Check the latest links after saving.</small>
    {:else if dirty}
      <small>Save your changes before refreshing this edition.</small>
    {/if}
  {/if}
</section>

<style>
  .catalog { max-inline-size: 42rem; }
  section { min-inline-size: 0; overflow-wrap: anywhere; }
</style>
