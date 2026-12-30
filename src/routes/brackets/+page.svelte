<script lang="ts">
  import { tick } from 'svelte'
  import { api, HttpError, formatDateTime } from '#lib/services'
  import { useSession } from '#lib/session.svelte'
  import Access from '#lib/ui/Access.svelte'
  import Create from './Create.svelte'
  import { roundNames, type Layout, type Summary } from './types'
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte'

  let confirmDialog: ConfirmDialog

  const session = useSession()
  const presets = [4, 8, 16, 64].map(size => ({
    name: size === 64 ? 'College Basketball' : `${size} Entrants`, size, rounds: roundNames(size)
  }))
  let brackets = $state<Summary[]>([])
  let creating = $state<{ layout: Layout; template: boolean } | null>(null)
  let error = $state('')
  let loading = $state(true)
  let deleting = $state('')
  let deleteError = $state('')
  let refresh = $state(0)
  const masters = $derived(brackets.filter(b => !b.template))
  const templates = $derived(brackets.filter(b => b.template))

  let origin = { id: '', scroll: 0 }
  async function start(button: HTMLButtonElement, layout: Layout, template = false) {
    origin = { id: button.id, scroll: window.scrollY }
    creating = { layout, template }
    await tick()
    document.getElementById('back-to-brackets')?.focus()
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  async function cancel() {
    creating = null
    await tick()
    document.getElementById(origin.id)?.focus({ preventScroll: true })
    window.scrollTo({ top: origin.scroll, behavior: 'instant' })
  }

  async function remove(bracket: Summary) {
    if (!session.canAdmin || deleting) return
    if (!await confirmDialog.ask(
      bracket.template ? `Delete the template “${bracket.name}”?` : `Delete “${bracket.name}” and all its results and player picks?`,
      bracket.template ? 'Existing brackets will stay intact.' : 'This cannot be undone.'
    )) return
    deleting = bracket.id
    deleteError = ''
    try {
      await api.delete('/api/brackets/' + encodeURIComponent(bracket.id))
    } catch (failure) {
      // Another administrator may already have removed this bracket.
      if (!(failure instanceof HttpError && failure.status === 404)) {
        deleteError = failure instanceof Error ? failure.message : 'Could not delete the bracket.'
        return
      }
    } finally { deleting = '' }
    brackets = brackets.filter(item => item.id !== bracket.id)
  }

  $effect(() => {
    if (!session.hasMemberAccess) return
    void refresh
    const controller = new AbortController()
    loading = true
    error = ''
    api.get<Summary[]>('/api/brackets', controller.signal).then(data => {
      if (!controller.signal.aborted) brackets = data
    }).catch(() => {
      if (!controller.signal.aborted) error = 'Could not load brackets.'
    }).finally(() => {
      if (!controller.signal.aborted) loading = false
    })
    return () => controller.abort()
  })
</script>

<ConfirmDialog bind:this={confirmDialog} />

{#snippet deleteButton(bracket: Summary)}
  <button type="button" class="danger" disabled={!!deleting}
    aria-label={`Delete ${bracket.template ? 'Template' : 'Bracket'} ${bracket.name}`}
    onclick={() => remove(bracket)}>{deleting === bracket.id ? 'Deleting…' : 'Delete'}</button>
{/snippet}

{#snippet useTemplate(layout: Layout, id: string)}
  <button class="preset" {id} onclick={event => start(event.currentTarget, layout)}>
    <strong>{layout.name}</strong>
    <span class="muted">{layout.size - 1} matches · {layout.rounds.length} rounds</span>
    <span>Use Template →</span>
  </button>
{/snippet}

<svelte:head><title>Brackets · NerdHub</title></svelte:head>
<Access>
  <div class="section-heading">
    <h1>Brackets</h1>
    {#if session.canAdmin && !creating}
      <button class="primary" id="new-bracket" onclick={event => start(event.currentTarget, presets[0])}>New Bracket</button>
    {/if}
  </div>
  {#if creating}
    <Create {...creating} {cancel} saved={() => { creating = null; refresh++ }} />
  {:else if loading}
    <p role="status" class="page-section">Loading brackets…</p>
  {:else if error}
    <p class="error page-section" role="alert">{error}</p>
    <button onclick={() => { refresh++ }}>Retry</button>
  {:else}
    {#if deleteError}<p class="error" role="alert">{deleteError}</p>{/if}
    <section class="page-section">
      <h2>Master Brackets</h2>
      {#each masters as bracket (bracket.id)}
        <div class="panel actions entry">
          <a class="section-heading" href={'/brackets/' + bracket.id}>
            <div>
              <strong>{bracket.name}</strong>
              {#if bracket.pickDeadline}<div class="muted">Pick deadline · {formatDateTime(bracket.pickDeadline)}</div>{/if}
              <div class="muted">{bracket.size} entrants · {bracket.completed} of {bracket.size - 1} results</div>
            </div>
            {#if bracket.champion}<span>Winner · {bracket.champion}</span>
            {:else}<progress aria-label="Matches Completed" value={bracket.completed} max={bracket.size - 1}></progress>{/if}
          </a>
          {#if session.canAdmin}{@render deleteButton(bracket)}{/if}
        </div>
      {:else}
        <p class="muted">No brackets yet. {session.canAdmin ? 'Start from a template or create a custom draw.' : 'Your organizer can create a bracket for everyone to pick from.'}</p>
      {/each}
    </section>
    {#if session.canAdmin}
      <section class="page-section">
        <div class="section-heading">
          <h2>Reusable Templates</h2>
          <button id="new-template" onclick={event => start(event.currentTarget, presets[0], true)}>New Template</button>
        </div>
        <div class="grid">
          {#each templates as template (template.id)}
            <div class="panel template">
              {@render useTemplate(template, 'template-' + template.id)}
              {@render deleteButton(template)}
            </div>
          {/each}
          {#each presets as layout}
            <div class="panel template">{@render useTemplate(layout, 'preset-' + layout.size)}</div>
          {/each}
        </div>
      </section>
    {/if}
  {/if}
</Access>

<style>
  .entry { margin-block: .6rem; }
  .entry a { flex: 1; min-width: 0; text-decoration: none; }
  .entry, .preset { overflow-wrap: anywhere; }
  strong { display: block; font-size: var(--text-subtitle); color: var(--ink); }
  .entry span { color: var(--gold); }
  .grid { margin-top: 1rem; }
  .template { display: flex; flex-direction: column; align-items: start; gap: .75rem; }
  .preset { width: 100%; flex: 1; background: none; border: none; padding: 0; text-align: left; display: grid; gap: .45rem; align-content: start; color: var(--accent); }
  .entry:hover, .template:hover { border-color: var(--accent); }
  progress { max-width: 100%; }
</style>
