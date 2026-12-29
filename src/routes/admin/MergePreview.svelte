<script lang="ts">
  import { tick, onDestroy } from 'svelte'
  import { gameService, type MergePreview } from '#lib/game-service'
  import { formatPlaytime } from '#lib/game-utils'

  let modal: HTMLDialogElement
  let preview = $state<MergePreview | null>(null)
  let resolve: ((result: number | null) => void) | undefined
  export async function review(pairs: { sourceId: string; targetId: string }[]) {
    preview = await gameService.previewMerge(pairs)
    await tick()
    if (!modal?.isConnected) return null
    modal.showModal()
    return new Promise<number | null>(done => { resolve = done })
  }
  onDestroy(() => resolve?.(null))
</script>
<dialog bind:this={modal} aria-labelledby="preview-heading" onclose={() => {
  resolve?.(modal.returnValue === 'merge' ? preview?.revision ?? null : null)
  modal.returnValue = ''
  resolve = undefined
  preview = null
}}>
  <h2 id="preview-heading">Review Merge</h2>
  <p>Each title below will appear once. Its editions and their playtime stay in the database.</p>
  <div class="previews">
    {#each preview?.titles ?? [] as title}
      <section class="panel">
        <h3>{title.name}</h3>
        <p>{title.owners} {title.owners === 1 ? 'owner' : 'owners'} · {formatPlaytime(title.minutes)} combined</p>
        <ul>
          {#each title.editions as edition}
            <li>{edition.name} · {edition.stores.join(', ') || edition.librarySource || edition.platformName || 'Manual'}
              {#if edition.appid} · Steam {edition.appid}{/if} · {formatPlaytime(edition.totalPlaytimeMinutes)}</li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
  <form method="dialog" class="actions">
    <button value="cancel">Cancel</button><button value="merge" class="primary">Confirm Merge</button>
  </form>
</dialog>

<style>
  dialog { width: min(38rem, 94vw); }
  .previews { max-block-size: 50dvh; overflow-y: auto; margin-block: 1rem; }
  .previews ul { padding-inline-start: 1.25rem; }
</style>
