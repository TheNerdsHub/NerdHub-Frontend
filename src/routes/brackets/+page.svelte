<script lang="ts">
  import { api } from '#lib/services'
  import { useSession } from '#lib/session.svelte'
  import Access from '#lib/ui/Access.svelte'
  import Create from './Create.svelte'
  import { roundNames, type Layout, type Summary } from './types'

  const session = useSession()
  const presets = [4, 8, 16, 64].map(size => ({
    name: size === 64 ? 'College basketball' : `${size} entrants`, size, rounds: roundNames(size)
  }))
  let brackets = $state<Summary[]>([])
  let creating = $state<{ layout: Layout; template: boolean } | null>(null)
  let error = $state('')
  let loading = $state(true)
  let refresh = $state(0)
  const masters = $derived(brackets.filter(b => !b.template))
  const templates = $derived([...brackets.filter(b => b.template), ...presets])

  $effect(() => {
    if (!session.canViewQuotes) return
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

<svelte:head><title>Brackets · NerdHub</title></svelte:head>
<Access>
  <div class="section-heading">
    <h1>Brackets</h1>
    {#if session.canAdmin && !creating}
      <button class="primary" onclick={() => { creating = { layout: presets[0], template: false } }}>New bracket</button>
    {/if}
  </div>
  {#if creating}
    <Create {...creating} cancel={() => { creating = null }} saved={() => { creating = null; refresh++ }} />
  {:else if loading}
    <p role="status" class="page-section">Loading brackets…</p>
  {:else if error}
    <p class="error page-section" role="alert">{error}</p>
    <button onclick={() => { refresh++ }}>Retry</button>
  {:else}
    <section class="page-section">
      <h2>Master brackets</h2>
      {#each masters as bracket (bracket.id)}
        <a class="panel section-heading entry" href={'/brackets/' + bracket.id}>
          <div>
            <strong>{bracket.name}</strong>
            <div class="muted">{bracket.size} entrants · {bracket.completed} of {bracket.size - 1} results</div>
          </div>
          {#if bracket.champion}<span>Winner · {bracket.champion}</span>
          {:else}<progress aria-label="Matches completed" value={bracket.completed} max={bracket.size - 1}></progress>{/if}
        </a>
      {:else}
        <p class="muted">No brackets yet. {session.canAdmin ? 'Start from a template or create a custom draw.' : 'Your organizer can create a bracket for everyone to pick from.'}</p>
      {/each}
    </section>
    {#if session.canAdmin}
      <section class="page-section">
        <div class="section-heading">
          <h2>Reusable templates</h2>
          <button onclick={() => { creating = { layout: presets[0], template: true } }}>New template</button>
        </div>
        <div class="grid">
          {#each templates as layout}
            <button class="panel preset" onclick={() => { creating = { layout, template: false } }}>
              <strong>{layout.name}</strong>
              <span class="muted">{layout.size - 1} matches · {layout.rounds.length} rounds</span>
              <span>Use template →</span>
            </button>
          {/each}
        </div>
      </section>
    {/if}
  {/if}
</Access>

<style>
  .entry { margin-block: .6rem; text-decoration: none; }
  .entry, .preset { overflow-wrap: anywhere; }
  strong { display: block; font-size: 1.1rem; color: var(--ink); }
  .entry span { color: var(--gold); }
  .grid { margin-top: 1rem; }
  .preset { text-align: left; display: grid; gap: .45rem; align-content: start; color: var(--accent); }
  .entry:hover, .preset:hover { border-color: var(--accent); }
  progress { max-width: 100%; }
</style>
