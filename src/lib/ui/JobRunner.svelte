<script lang="ts">
  import type { Snippet } from 'svelte'
  import { invalidateAll } from '$app/navigation'
  import { getPreference, savePreference } from '#lib/preferences'
  import { gameService, HttpError } from '#lib/services'
  import { invalidateReads } from '#lib/catalog'
  import { jobPollDelay } from '#lib/jobs'

  let { title, start, label, disabled = false, resultActions, onComplete }: {
    title: string
    label?: string
    disabled?: boolean
    start: () => Promise<{ operationId: string }>
    resultActions?: Snippet<[string, Record<string, unknown>]>
    onComplete?: () => void
  } = $props()
  const storageKey = $derived(`nerdhub-update-${title}`)
  let id = $state('')
  let starting = $state(false)
  let progress = $state<Awaited<ReturnType<typeof gameService.getProgress>> | null>(null)
  let expired = $state(false)
  let interrupted = $state(false)
  let error = $state('')
  const running = $derived(starting || Boolean(id && !expired && progress?.progress !== 100))

  $effect(() => {
    id = getPreference(storageKey, '')
  })

  $effect(() => {
    const operation = id
    if (!operation) return
    const completionKey = `${storageKey}-completed`
    let timer: ReturnType<typeof setTimeout> | undefined
    const controller = new AbortController()
    progress = null
    expired = false
    interrupted = false

    async function poll() {
      try {
        const next = await gameService.getProgress(operation, controller.signal)
        if (controller.signal.aborted) return
        progress = next
        interrupted = false
        if (next.progress === 100) {
          if (getPreference(completionKey, '', 'sessionStorage') !== operation) {
            savePreference(completionKey, operation, 'sessionStorage')
            invalidateReads('/api/catalog?', '/api/catalog/filters', '/api/catalog/featured', '/api/Games/')
            void invalidateAll()
            onComplete?.()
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
        interrupted = true
        timer = setTimeout(poll, jobPollDelay())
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
      <div class="section-heading"><span>{progress?.phase ?? 'Starting'}</span><span>{progress?.progress ?? 0}%</span></div>
      <progress aria-label={`${label ?? title} progress`} value={progress?.progress ?? 0} max="100"></progress>
      <p>{interrupted ? 'Connection interrupted. Retrying…' : progress?.message ?? ''}</p>
    </div>
  {/if}
  {#if expired}<p class="muted">This update record has expired.</p>{/if}
  {#if progress?.result}
    {@const result = progress.result}
    {#if typeof result.totalGamesCount === 'number'}
      <p>{result.totalGamesCount} games · {result.updatedGamesCount} updated · {result.skippedGamesCount} skipped · {result.failedGamesCount} failed</p>
    {/if}
    {#if resultActions && progress.progress === 100}
      {#key id}{@render resultActions(id, result)}{/key}
    {/if}
    <details><summary>Full results</summary><pre>{JSON.stringify(result, null, 2)}</pre></details>
  {/if}
</div>
