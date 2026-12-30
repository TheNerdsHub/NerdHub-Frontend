<script lang="ts">
  import { onDestroy, tick } from 'svelte'

  const uid = $props.id()
  let dialog = $state<HTMLDialogElement>()
  let decline = $state<HTMLButtonElement>()
  let paragraphs = $state<string[]>([])
  let resolve: ((accepted: boolean) => void) | undefined

  export async function ask(message: string, ...details: string[]) {
    if (resolve) return false
    paragraphs = [message, ...details]
    const answer = new Promise<boolean>(done => { resolve = done })
    await tick()
    if (!dialog?.isConnected) return false
    dialog.showModal()
    decline?.focus()
    return answer
  }

  // Release the request immediately so a second action can open its own dialog
  // before the browser dispatches the previous dialog’s close event.
  function finish(accepted: boolean) {
    dialog?.close()
    resolve?.(accepted)
    resolve = undefined
    paragraphs = []
  }

  onDestroy(() => resolve?.(false))
</script>

{#if paragraphs.length}
  <dialog bind:this={dialog} aria-labelledby={uid + '-title'} aria-describedby={uid + '-message'}
    oncancel={event => { event.preventDefault(); finish(false) }}>
    <h2 id={uid + '-title'}>Are You Sure?</h2>
    <div id={uid + '-message'}>
      {#each paragraphs as paragraph}
        <p>{paragraph}</p>
      {/each}
    </div>
    <div class="actions">
      <button type="button" class="primary" onclick={() => finish(true)}>Yes</button>
      <button type="button" bind:this={decline} onclick={() => finish(false)}>No</button>
    </div>
  </dialog>
{/if}

<style>
  dialog { width: min(29rem, calc(100% - 2rem)); padding: 1.25rem; overflow-wrap: anywhere; }
  p { text-wrap: balance; }
  .actions { justify-content: end; margin-top: 1rem; }
  button { min-width: 5rem; }
</style>
