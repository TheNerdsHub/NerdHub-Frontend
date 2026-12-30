<script lang="ts">
  import { quoteService, type SpeakerList } from '#lib/quote-service'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  let { disabled, onChange }: { disabled: boolean; onChange: () => void } = $props()
  const heading = $props.id()
  let dialog: HTMLDialogElement
  let list = $state.raw<SpeakerList | null>(null)
  let source = $state('')
  let target = $state('')
  let busy = $state(false)
  let error = $state('')
  let notice = $state('')

  async function reload() {
    list = null
    source = target = error = ''
    busy = true
    try {
      list = await quoteService.speakers()
    } catch {
      error = 'Could not load speakers.'
    } finally {
      busy = false
    }
  }

  async function change(from: string, into: string | null) {
    if (busy || !list || !from || from === into) return
    const message = into ? 'Merge “' + from + '” into “' + into + '”?' : 'Undo the merge for “' + from + '”?'
    if (!await confirmDialog.ask(message)) return
    busy = true
    notice = error = ''
    try {
      await quoteService.changeSpeaker(from, into, list.revision)
      notice = into ? 'Merged ' + from + ' into ' + into + '.' : 'Restored ' + from + ' as a separate speaker.'
      onChange()
      await reload()
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Could not update this speaker.'
    } finally {
      busy = false
    }
  }
</script>

<ConfirmDialog bind:this={confirmDialog} />

<button type="button" disabled={disabled || busy} onclick={() => {
  notice = ''
  dialog.showModal()
  void reload()
}}>Merge Speakers</button>
<dialog bind:this={dialog} aria-labelledby={heading} oncancel={event => { if (busy) event.preventDefault() }}>
  <div class="section-heading">
    <h2 id={heading}>Merge Speakers</h2>
    <button type="button" disabled={busy} onclick={() => dialog.close()}>Close</button>
  </div>
  <p>Use one name for the same person across all channels, including archived and future quotes. The original messages stay intact.</p>
  {#if error}<p role="alert" class="error">{error} <button onclick={reload}>Reload</button></p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if list}
    <div class="names">
      <label>Alias to Merge
        <select bind:value={source} disabled={busy}>
          <option value="">Choose a Speaker</option>
          {#each list.speakers as entry}
            <option value={entry.name} disabled={entry.name === target}>{entry.name} ({entry.count})</option>
          {/each}
        </select>
      </label>
      <label>Name to Keep
        <select bind:value={target} disabled={busy}>
          <option value="">Choose a Speaker</option>
          {#each list.speakers as entry}
            <option value={entry.name} disabled={entry.name === source}>{entry.name} ({entry.count})</option>
          {/each}
        </select>
      </label>
    </div>
    <button class="primary" type="button" disabled={busy || !source || !target || source === target}
      onclick={() => change(source, target)}>Merge Names</button>
    {#if list.rules.length}
      <h3>Previous Merges</h3>
      {#each list.rules as rule (rule.source)}
        <div class="section-heading rule">
          <span>{rule.source} → {rule.target}</span>
          <button type="button" aria-label={'Undo Merge for ' + rule.source} disabled={busy}
            onclick={() => change(rule.source, null)}>Undo</button>
        </div>
      {/each}
    {/if}
  {:else if busy}
    <p role="status">Loading Speakers…</p>
  {/if}
</dialog>

<style>
  dialog { width: min(34rem, 95vw); max-height: 85dvh; overflow-wrap: anywhere; }
  .section-heading { margin-bottom: .75rem; }
  .names, label { display: grid; grid-template-columns: minmax(0, 1fr); gap: .45rem; }
  .names { margin-block: 1rem; gap: .8rem; }
  select { min-width: 0; }
  h3 { margin-top: 1.35rem; }
  .rule { border-top: 1px solid var(--line); padding-top: .75rem; }
</style>
