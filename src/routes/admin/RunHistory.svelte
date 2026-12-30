<script lang="ts">
  import { titleLabel } from '#lib/labels'
  import JobResult from '#lib/ui/JobResult.svelte'
  import { onMount } from 'svelte'
  import { gameService, formatDateTime } from '#lib/services'
  import { matchSteamLabel, type Run, type JobProgress } from '#lib/jobs'
  import { catalogChanged } from '#lib/catalog'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let runs = $state<Run[]>([])
  let details = $state<JobProgress>()
  let expanded = $state('')
  let error = $state('')
  let notice = $state('')
  let pending = $state('')
  let loading = $state(true)
  let request: AbortController | undefined
  let detailRequest: AbortController | undefined
  const active = $derived(runs.filter(run => run.progress.progress < 100))
  const latest = $derived(runs.find(run => run.progress.phase === 'Completed')?.completedAt)

  async function load() {
    request?.abort()
    request = new AbortController()
    const { signal } = request
    try {
      const next = await gameService.listRuns(signal)
      if (signal.aborted) return
      if (active.some(run => next.some(item => item.operationId === run.operationId && item.progress.progress === 100)))
        catalogChanged()
      runs = next
      error = ''
    } catch (failure) {
      if (!signal.aborted) error = failure instanceof Error ? failure.message : 'Could not load update history.'
    } finally { if (!signal.aborted) loading = false }
  }

  onMount(() => {
    void load()
    const resume = () => { if (!document.hidden) void load() }
    const timer = setInterval(() => { if (!error && active.length) resume() }, 5000)
    document.addEventListener('visibilitychange', resume)
    return () => {
      request?.abort()
      detailRequest?.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', resume)
    }
  })

  async function inspect(id: string) {
    detailRequest?.abort()
    details = undefined
    if (expanded === id) { expanded = ''; return }
    expanded = id
    detailRequest = new AbortController()
    const { signal } = detailRequest
    try {
      const result = await gameService.getProgress(id, signal)
      if (!signal.aborted) details = result
    } catch (failure) {
      if (!signal.aborted) {
        expanded = ''
        error = failure instanceof Error ? failure.message : 'Run details unavailable.'
      }
    }
  }

  async function change(run: Run, cancel: boolean) {
    if (pending || (cancel && !await confirmDialog.ask('Stop this run?', 'Changes already saved will remain.'))) return
    error = notice = ''
    pending = run.operationId
    try {
      if (cancel) {
        await gameService.cancelRun(pending)
        notice = 'Cancellation requested.'
      } else {
        const { operationIds } = await gameService.retryRun(pending)
        notice = operationIds.length === 1 ? 'Retry queued.' : `${operationIds.length} retries queued.`
      }
      await load()
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not update this run.'
    } finally { pending = '' }
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

<section class="panel">
  <div class="section-heading">
    <h2>Run History</h2>
    <button disabled={loading} onclick={load}>Refresh</button>
  </div>
  <p class="muted">The latest 100 runs across sessions. Completed runs are kept for 30 days.</p>
  {#if latest}<p>Last success · {formatDateTime(latest)}</p>{/if}
  <p class="muted">Retries target failed items when available. A cancelled run or a failure without item details restarts the original request.</p>
  {#if error}<p role="alert" class="error">{error}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if loading}<p role="status">Loading runs…</p>{/if}
  {#each runs as run (run.operationId)}
    {@const id = run.operationId}
    {@const finished = run.progress.progress === 100}
    <article>
      <div class="section-heading">
        <div>
          <h3>{run.kind === 'SteamIgdb' ? matchSteamLabel : titleLabel(run.kind.replace(/([a-z])([A-Z])/g, '$1 $2'))} · {titleLabel(run.progress.phase)}</h3>
          <small class="muted">{formatDateTime(run.queuedAt)} · {run.attempt ? 'Attempt ' + run.attempt : 'Queued'}{run.retryOf ? ' · Retry' : ''}</small>
        </div>
        <div class="actions">
          {#if finished}
            <button aria-expanded={expanded === id} onclick={() => inspect(id)}>{expanded === id ? 'Hide Details' : 'Details'}</button>
            {#if run.progress.phase !== 'Completed'}
              <button disabled={!!pending} onclick={() => change(run, false)}>Retry Run</button>
            {/if}
          {:else}
            <button disabled={!!pending || !!run.cancelRequestedAt} onclick={() => change(run, true)}>
              {run.cancelRequestedAt ? 'Stopping…' : 'Cancel Run'}
            </button>
          {/if}
        </div>
      </div>
      {#if !finished}<progress aria-label={run.kind} value={run.progress.progress} max="100"></progress>{/if}
      <p>{run.progress.provider ? run.progress.provider + ' · ' : ''}{run.progress.message}</p>
      {#if expanded === id}
        <small>Run {id}{run.retryOf ? ' · Retry of ' + run.retryOf : ''}</small>
        {#if details?.result}
          <JobResult result={details.result} />
        {:else if details}
          <p>No further details were recorded.</p>
        {:else}
          <p role="status">Loading details…</p>
        {/if}
      {/if}
    </article>
  {:else}{#if !loading && !error}<p>No recent jobs.</p>{/if}{/each}
</section>

<style>
  article { border-top: 1px solid var(--line); padding-block: .9rem; }
  article h3 { margin-bottom: .1rem; }
  p, progress { margin-top: .6rem; }
  article p { margin-bottom: 0; }
  progress { width: 100%; }
</style>
