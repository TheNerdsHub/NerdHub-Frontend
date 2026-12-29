<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { HttpError } from '#lib/api'
  import { quoteService, type BulkSpeakerPreview, type SelectedSpeakers } from '#lib/quote-service'

  let { ids, archived, close, saved }: {
    ids: string[]
    archived: boolean
    close: (refresh: boolean) => void
    saved: (changed: number, conflicts: number) => void
  } = $props()
  const uid = $props.id()
  let dialog: HTMLDialogElement
  let heading: HTMLHeadingElement
  let content: HTMLDivElement
  let selection = $state.raw<SelectedSpeakers>()
  let source = $state('')
  let target = $state('')
  let updateDialogue = $state(true)
  let preview = $state.raw<BulkSpeakerPreview>()
  let busy = $state<'load' | 'preview' | 'page' | 'save' | ''>('')
  let error = $state('')
  let refresh = $state(false)
  const valid = $derived(source && target.trim() && source !== target.trim())

  onMount(() => {
    dialog.showModal()
    void load()
  })

  async function focusHeading() {
    await tick()
    if (!dialog?.open) return
    content.scrollTop = 0
    heading.focus()
  }

  async function run(action: Exclude<typeof busy, ''>, request: () => Promise<void>) {
    if (busy || refresh) return
    error = ''
    busy = action
    try {
      await request()
    } catch (reason) {
      const stale = reason instanceof HttpError && reason.status === 409
      refresh = stale || action === 'save'
      error = action === 'save' && !stale
        ? 'Could not confirm how many quotes were updated. Refresh the library and check the speakers before trying again.'
        : reason instanceof Error ? reason.message : 'Could not load these speakers.'
      await focusHeading()
    } finally {
      busy = ''
    }
  }

  function load() {
    return run('load', async () => {
      selection = await quoteService.selectedSpeakers(ids, archived)
      if (selection.speakers.length === 1) source = selection.speakers[0].name
    })
  }

  function check(event: SubmitEvent) {
    event.preventDefault()
    if (!valid || !selection || preview) return
    const key = selection.selection
    void run('preview', async () => {
      preview = await quoteService.previewReplacement(key, source, target, updateDialogue)
      await focusHeading()
    })
  }

  function showPage(page: number) {
    if (!preview) return
    const token = preview.token
    void run('page', async () => {
      preview = await quoteService.replacementPage(token, page)
      await focusHeading()
    })
  }

  function confirm() {
    if (!preview || error) return
    const token = preview.token
    void run('save', async () => {
      const result = await quoteService.replaceSelectedSpeaker(token)
      dialog.close()
      saved(result.changed, result.conflicts)
    })
  }
</script>

<dialog bind:this={dialog} aria-labelledby={uid} onclose={() => close(refresh)}
  oncancel={event => { if (busy === 'save') event.preventDefault() }}>
  <header class="section-heading">
    <h2 id={uid} tabindex="-1" bind:this={heading}>Reassign Selected Speakers</h2>
    <button type="button" disabled={busy === 'save'} onclick={() => dialog.close()}>{refresh ? 'Refresh Quotes' : 'Cancel'}</button>
  </header>
  <div class="content" bind:this={content}>
    {#if error}
      <p role="alert" class="error">{error}</p>
      {#if !selection && !refresh}<button type="button" onclick={load} disabled={!!busy}>Retry</button>{/if}
    {/if}
    {#if refresh}
      <p>Review the latest quotes before making another selection.</p>
    {:else if preview}
      {@const skipped = preview.selected - preview.changed}
      <h3>Replace “{source}” with “{target.trim()}”</h3>
      <p role="status">
        {preview.changed} of {preview.selected} selected {archived ? 'archived ' : ''}{preview.selected === 1 ? 'quote' : 'quotes'} will change.
        {#if skipped}{skipped} without that exact speaker will stay unchanged.{/if}
        {#if preview.combined}Repeated names will be combined in {preview.combined} {preview.combined === 1 ? 'quote' : 'quotes'}.{/if}
      </p>
      {#if preview.changedLines}
        <p>{preview.changedLines} matching dialogue {preview.changedLines === 1 ? 'label' : 'labels'} will change.</p>
      {/if}
      {#if preview.reviewLines}
        <p class="review">Check {preview.reviewLines} unchanged dialogue {preview.reviewLines === 1 ? 'line' : 'lines'}. Quotes with these lines appear first.</p>
      {/if}
      {#if preview.pages > 1}
        {@const page = preview.page}
        {@const pages = preview.pages}
        <nav class="actions" aria-label="Preview pages">
          <button disabled={!!busy || page === 1} onclick={() => showPage(1)}>First</button>
          <button disabled={!!busy || page === 1} onclick={() => showPage(page - 1)}>Previous</button>
          <span aria-live="polite">Page {page} of {pages}</span>
          <button disabled={!!busy || page === pages} onclick={() => showPage(page + 1)}>Next</button>
          <button disabled={!!busy || page === pages} onclick={() => showPage(pages)}>Last</button>
        </nav>
      {/if}
      {#each preview.items as { id, before, after } (id)}
        <article>
          <div class="comparison">
            {#each [before, after] as version, index}
              <section>
                <h3>{index ? 'After' : 'Before'}</h3>
                <p>{version.quotedPersons.join(', ')}</p>
                {#if version.quotedPersons.join(', ') !== version.resolvedPersons.join(', ')}
                  <p class="muted">Shown as {version.resolvedPersons.join(', ')}</p>
                {/if}
                <blockquote>{version.quoteText}</blockquote>
              </section>
            {/each}
          </div>
          {#if after.changedLines.length}<p>Updated dialogue labels on lines {after.changedLines.join(', ')}.</p>{/if}
          {#if after.reviewLines.length}<p class="review">Review unchanged labels on lines {after.reviewLines.join(', ')}.</p>{/if}
        </article>
      {/each}
    {:else if selection}
      <p>{selection.selected} {archived ? 'archived ' : ''}{selection.selected === 1 ? 'quote' : 'quotes'} selected.
        Only exact, case-sensitive matches of the stored name will change. Other speakers, submitters and aliases stay the same.</p>
      {#if selection.speakers.length}
        <form onsubmit={check}>
          <label for={uid + '-find'}>Find speaker</label>
          <select id={uid + '-find'} required disabled={!!busy} bind:value={source}>
            <option value="" disabled>Choose a stored name</option>
            {#each selection.speakers as speaker (speaker.name)}
              <option value={speaker.name}>{speaker.name}{speaker.shownAs !== speaker.name ? ' (shown as ' + speaker.shownAs + ')' : ''} · {speaker.count}</option>
            {/each}
          </select>
          <label for={uid + '-replace'}>Replace with</label>
          <input id={uid + '-replace'} type="text" list={uid + '-names'} required maxlength="128"
            placeholder="Speaker name" disabled={!!busy} bind:value={target}>
          <datalist id={uid + '-names'}>
            {#each selection.speakers as speaker (speaker.name)}
              {#if speaker.name !== source}<option value={speaker.name}></option>{/if}
            {/each}
          </datalist>
          <label><input type="checkbox" disabled={!!busy} bind:checked={updateDialogue}> Update matching dialogue labels</label>
          <p class="muted">Only exact labels before quoted speech can change. The words inside quotation marks stay the same.</p>
          <button class="primary" disabled={!valid || !!busy}>{busy ? 'Checking…' : 'Preview Changes'}</button>
        </form>
      {:else}
        <p>No stored speakers to replace. Use Reassign Speakers on an individual quote to add a name.</p>
      {/if}
    {:else if busy}
      <p role="status">Loading selected speakers…</p>
    {/if}
  </div>
  {#if preview && !refresh}
    <footer class="actions">
      <button type="button" disabled={!!busy} onclick={() => {
        error = ''
        preview = undefined
        void focusHeading()
      }}>Edit Replacement</button>
      <button type="button" class="primary" disabled={!!busy || !!error} onclick={confirm}>
        {busy === 'save' ? 'Saving…' : 'Confirm ' + preview.changed + (preview.changed === 1 ? ' Change' : ' Changes')}
      </button>
    </footer>
  {/if}
</dialog>

<style>
  dialog { width: min(48rem, 95vw); max-height: 90dvh; overflow-wrap: anywhere; }
  dialog[open] { display: flex; flex-direction: column; gap: .85rem; }
  header, footer { flex: none; }
  .content { overflow: auto; overscroll-behavior: contain; padding: .4rem; }
  form { display: grid; grid-template-columns: minmax(0, 1fr); gap: .4rem; }
  select, input[type=text] { min-width: 0; margin-bottom: .5rem; }
  form button { justify-self: start; }
  nav { margin-bottom: .65rem; }
  article { border-top: 1px solid var(--line); padding-block: .85rem .3rem; }
  .comparison { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(17rem, 100%), 1fr)); gap: .75rem; }
  .comparison section:last-child h3, .review { color: var(--accent); }
  blockquote { white-space: pre-wrap; }
  footer { justify-content: flex-end; }
  @media (max-width: 30rem) {
    dialog { padding: .75rem; }
    header { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
    header h2 { font-size: var(--text-subtitle); }
    nav, footer { font-size: var(--text-small); gap: .4rem; }
    footer { display: grid; grid-template-columns: 1fr 1fr; align-items: stretch; }
    button { font-size: inherit; padding-inline: .6rem; }
  }
  @media (max-height: 24rem) {
    .content { overflow: visible; }
  }
</style>
