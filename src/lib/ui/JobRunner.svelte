<script lang="ts">
  import { titleLabel } from '#lib/labels'
  import JobResult from './JobResult.svelte'
  import type { Snippet } from 'svelte'
  import { invalidateAll } from '$app/navigation'
  import { getPreference, savePreference } from '#lib/preferences'
  import { gameService, HttpError } from '#lib/services'
  import { catalogChanged } from '#lib/catalog'
  import { jobPollDelay, type JobProgress } from '#lib/jobs'

  let { title, start, label, disabled = false, resultActions, onComplete }: {
    title: string
    label?: string
    disabled?: boolean
    start: () => Promise<{ operationId: string }>
    resultActions?: Snippet<[string, Record<string, unknown>]>
    onComplete?: (operationId: string, progress: JobProgress) => void
  } = $props()
  const storageKey = $derived(`nerdhub-update-${title}`)
  let id = $state('')
  let starting = $state(false)
  let progress = $state<Awaited<ReturnType<typeof gameService.getProgress>> | null>(null)
  let expired = $state(false)
  let interrupted = $state(false)
  let paused = $state(false)
  let resume = $state(0)
  let error = $state('')
  const running = $derived(starting || Boolean(id && !expired && progress?.progress !== 100))
  export function isRunning() { return running }

  $effect(() => {
    id = getPreference(storageKey, '')
  })

  $effect(() => {
    void resume
    const operation = id
    if (!operation) return
    const completionKey = `${storageKey}-completed`
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0
    paused = false
    const controller = new AbortController()
    progress = null
    expired = false
    interrupted = false

    async function poll() {
      try {
        const next = await gameService.getProgress(operation, controller.signal)
        if (controller.signal.aborted) return
        failures = 0
        progress = next
        interrupted = false
        if (next.progress === 100) {
          if (getPreference(completionKey, '', 'sessionStorage') !== operation) {
            savePreference(completionKey, operation, 'sessionStorage')
            catalogChanged()
            void invalidateAll()
            onComplete?.(operation, next)
          }
          return
        }
        timer = setTimeout(poll, jobPollDelay(next.retryAfterSeconds))
      } catch (failure) {
        if (controller.signal.aborted) return
        if (failure instanceof HttpError && failure.status === 404) {
          expired = true
          return
        }
        failures++
        paused = failures >= 5 || (failure instanceof HttpError && [400, 401, 403].includes(failure.status))
        interrupted = !paused
        if (!paused) timer = setTimeout(poll, jobPollDelay(undefined, failures))
      }
    }

    void poll()
    return () => { controller.abort(); clearTimeout(timer) }
  })

  async function enqueue() {
    starting = true
    error = ''
    try {
      const { operationId } = await start()
      progress = null
      expired = false
      interrupted = false
      savePreference(storageKey, operationId)
      id = operationId
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Update could not start.'
    } finally {
      starting = false
    }
  }
</script>

<div class="job-runner">
  <button type="button" disabled={running || disabled} onclick={() => void enqueue()}>{running ? 'Running…' : label ?? `Start ${title}`}</button>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if running || progress?.progress === 100}
    <div aria-live="polite" class="job-progress">
      <div class="section-heading"><span>{titleLabel(progress?.phase ?? 'Starting')}</span><span>{progress?.progress ?? 0}%</span></div>
      <progress aria-label={`${label ?? title} progress`} value={progress?.progress ?? 0} max="100"></progress>
      {#if paused}
        <p role="alert">Status updates paused. The job may still be running.</p>
        <button type="button" onclick={() => resume++}>Retry Status</button>
      {:else}
        {#if progress?.provider}<strong>{progress.provider}</strong>{/if}
        <p>{interrupted ? 'Connection interrupted. Retrying…' : progress?.message ?? ''}</p>
      {/if}
    </div>
  {/if}
  {#if expired}<p class="muted">This update record has expired.</p>{/if}
  {#if progress?.result}
    {@const result = progress.result}
    {#key id}
      <JobResult {result}>
        {#if resultActions && progress.progress === 100 && !result.cancelled}
          {@render resultActions(id, result)}
        {/if}
        {#if ['Failed', 'Cancelled', 'Partial'].includes(progress.phase)}
          <a href="/admin?section=maintenance&tool=runs">Review or Retry in Run History</a>
        {/if}
      </JobResult>
    {/key}
  {/if}
</div>
