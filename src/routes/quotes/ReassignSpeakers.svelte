<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { HttpError } from '#lib/api'
  import { quoteService, type ReassignmentPreview, type SpeakerAssignment, type SpeakerSource } from '#lib/quote-service'

  let { id, close, saved }: { id: string; close: () => void; saved: () => void } = $props()
  let dialog: HTMLDialogElement
  let heading: HTMLHeadingElement
  let addButton = $state<HTMLButtonElement>()
  const title = $props.id()
  let source = $state.raw<SpeakerSource>()
  let speakers = $state<SpeakerAssignment[]>([])
  let updateDialogue = $state(true)
  let preview = $state.raw<ReassignmentPreview>()
  let busy = $state(false)
  let error = $state('')
  let stale = $state(false)

  onMount(() => {
    dialog.showModal()
    void load()
  })

  async function load() {
    busy = true
    error = ''
    stale = false
    preview = source = undefined
    try {
      source = await quoteService.speakerSource(id)
      speakers = source.quotedPersons.map((name, sourceIndex) => ({ name, sourceIndex }))
      if (!speakers.length) speakers.push({ name: '', sourceIndex: null })
      updateDialogue = true
    } catch {
      error = 'Unable to load the original speakers.'
    } finally {
      busy = false
    }
  }

  async function focusSpeaker(index: number) {
    await tick()
    const inputs = dialog.querySelectorAll<HTMLInputElement>('input[type=text]')
    const target = inputs[Math.min(index, inputs.length - 1)] ?? addButton
    target?.focus()
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!source || busy || stale) return
    error = ''
    busy = true
    try {
      if (preview) {
        await quoteService.reassignSpeakers(id, source.revision, preview.token)
        dialog.close()
        saved()
      } else {
        preview = await quoteService.previewReassignment(id, source, speakers, updateDialogue)
        await tick()
        heading.focus()
      }
    } catch (reason) {
      stale = reason instanceof HttpError && reason.status === 409
      error = reason instanceof Error ? reason.message : 'Could not update the speakers.'
      dialog.scrollTop = 0
    } finally {
      busy = false
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby={title} onclose={close} oncancel={event => { if (busy) event.preventDefault() }}>
  <div class="section-heading">
    <h2 id={title} tabindex="-1" bind:this={heading}>Reassign Speakers</h2>
    <button type="button" disabled={busy} onclick={() => dialog.close()}>Cancel</button>
  </div>
  {#if error}
    <p role="alert" class="error">{error}
      {#if stale || !source}<button type="button" onclick={load}>Reload</button>{/if}
    </p>
  {/if}
  {#if source}
    <p>Only this {source.archived ? 'archived ' : ''}quote changes. The submitter and speaker aliases stay the same.</p>
    <form onsubmit={submit}>
      <div class="comparison">
        <section class="panel">
          <h3>Before</h3>
          <p>Stored names · {source.quotedPersons.join(', ') || 'Unknown'}</p>
          <p class="muted">Shown as {Array.from(new Set(source.resolvedPersons)).join(', ') || 'Unknown'}</p>
          <blockquote>{source.quoteText}</blockquote>
        </section>
        {#if preview}
          {@const after = preview.after}
          <section class="panel">
            <h3>After</h3>
            <p>Stored names · {after.quotedPersons.join(', ') || 'None'}</p>
            <p class="muted">Shown as {after.resolvedPersons.join(', ') || 'Unknown'}</p>
            <blockquote>{after.quoteText}</blockquote>
            {#if speakers.length > after.quotedPersons.length}<p>Repeated names were combined.</p>{/if}
            {#if after.changedLines.length}<p>Updated dialogue labels on lines {after.changedLines.join(', ')}.</p>{/if}
            {#if after.reviewLines.length}
              <p class="review" role="status">Review the labels on lines {after.reviewLines.join(', ')}. They will stay unchanged.</p>
            {/if}
          </section>
        {/if}
      </div>
      {#if preview}
        <div class="actions">
          <button type="button" disabled={busy} onclick={() => { preview = undefined; void focusSpeaker(0) }}>Edit Speakers</button>
          <button class="primary" disabled={busy || stale}>{busy ? 'Saving…' : 'Confirm Reassignment'}</button>
        </div>
      {:else}
        <fieldset disabled={busy || stale}>
          <legend>Speakers</legend>
          {#each speakers as speaker, index (speaker)}
            <div class="speaker">
              <label>
                {#if speaker.sourceIndex === null}
                  New Speaker
                {:else}
                  {@const original = source.quotedPersons[speaker.sourceIndex]}
                  {@const resolved = source.resolvedPersons[speaker.sourceIndex]}
                  Replace {original}{original !== resolved ? ' (shown as ' + resolved + ')' : ''}
                {/if}
                <input type="text" required maxlength="128" bind:value={speaker.name}>
              </label>
              <button type="button" aria-label={'Remove Speaker ' + (index + 1)}
                onclick={() => { speakers.splice(index, 1); void focusSpeaker(index) }}>Remove</button>
            </div>
          {/each}
          <button type="button" disabled={speakers.length >= 128} bind:this={addButton} onclick={() => {
            speakers.push({ name: '', sourceIndex: null })
            void focusSpeaker(speakers.length - 1)
          }}>Add Speaker</button>
          {#if speakers.length}
            <label class="dialogue"><input type="checkbox" bind:checked={updateDialogue}> Update matching dialogue labels</label>
          {:else}
            <p>This quote will appear as Unknown. All dialogue stays unchanged.</p>
          {/if}
        </fieldset>
        <button class="primary" disabled={(!speakers.length && !source.quotedPersons.length) || busy || stale}>{busy ? 'Checking…' : 'Preview Changes'}</button>
      {/if}
    </form>
  {:else if busy}
    <p role="status">Loading speakers…</p>
  {/if}
</dialog>

<style>
  dialog { width: min(44rem, 95vw); max-height: 90dvh; overflow-wrap: anywhere; }
  .section-heading, fieldset, .comparison, .speaker { margin-bottom: .85rem; }
  .comparison { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr)); gap: .6rem; }
  blockquote { white-space: pre-wrap; margin-bottom: 0; }
  .speaker { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: .5rem; }
  .speaker label { display: grid; grid-template-columns: minmax(0, 1fr); gap: .3rem; }
  .dialogue { display: block; margin-top: .75rem; }
  .review { color: var(--accent); }
  .panel p:last-child, .panel blockquote + p { margin-block: .7rem 0; }
</style>
