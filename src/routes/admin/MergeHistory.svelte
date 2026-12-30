<script lang="ts">
  import { gameService, type MergeHistory } from '#lib/game-service'
  import { catalogChanged } from '#lib/catalog'
  import { formatDateTime } from '#lib/date-utils'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog
  let { onChanged }: { onChanged: () => void } = $props()
  let history = $state<MergeHistory | null>(null)
  let error = $state('')
  let busy = $state(false)
  let refresh = $state(0)
  $effect(() => {
    void refresh
    const controller = new AbortController()
    error = ''
    gameService.mergeHistory(controller.signal).then(data => {
      if (!controller.signal.aborted) history = data
    }).catch(e => { if (!controller.signal.aborted) error = e.message })
    return () => controller.abort()
  })
  async function undo(item: MergeHistory['items'][number]) {
    if (busy || !history) return
    const revision = history.revision
    if (!await confirmDialog.ask(`Restore “${item.source}” as a separate title?`, 'Its earlier editions will stay together.')) return
    busy = true
    try {
      await gameService.undoMerge(item.revision, revision)
      catalogChanged()
      onChanged()
      refresh++
    } catch (e) {
      error = e instanceof Error ? e.message : 'Could not undo this merge.'
    } finally { busy = false }
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />
<section class="panel">
  <div class="section-heading"><h2>Merge History</h2><button onclick={() => refresh++}>Refresh</button></div>
  <p class="muted">The latest 100 merges are recorded. Undo newer changes to the same title first.</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if history}
    {#each history.items as item (item.revision)}
      <div class="history-row">
        <div>
          <strong>{item.source} → {item.target}</strong>
          <div class="muted">{item.actor} · {formatDateTime(item.at)} · {item.editions} {item.editions === 1 ? 'edition' : 'editions'}</div>
        </div>
        {#if item.undoneAt}<small>Undone by {item.undoneBy} · {formatDateTime(item.undoneAt)}</small>
        {:else if item.canUndo}<button disabled={busy} onclick={() => undo(item)}>Undo Merge</button>
        {:else}<small>Later merge pending</small>{/if}
      </div>
    {:else}<p>No recorded merges yet.</p>{/each}
  {:else if !error}<p role="status">Loading history…</p>{/if}
</section>

<style>
  .history-row { border-top: 1px solid var(--line); display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; justify-content: space-between; padding-block: 1rem; }
</style>
