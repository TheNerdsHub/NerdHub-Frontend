<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import { getPreference, savePreference } from '#lib/preferences'

  let { title, subtitle, storageKey, controls, mobileSearch, children, actions, active = 0 }: {
    title: string; subtitle: string; storageKey: string; controls: Snippet; active?: number
    mobileSearch?: Snippet; actions?: Snippet; children: Snippet
  } = $props()
  const label = $props.id()
  let mobile = $state(false)
  let expanded = $state(true)
  let dialog = $state<HTMLDialogElement>()
  const count = $derived(active ? ` (${active})` : '')

  onMount(() => {
    expanded = getPreference(storageKey + '_sidebarOpen', true)
    if (typeof matchMedia !== 'function') return
    const query = matchMedia('(max-width: 767px)')
    const changed = () => { mobile = query.matches }
    changed()
    query.addEventListener('change', changed)
    return () => query.removeEventListener('change', changed)
  })

  function toggleSidebar() {
    expanded = !expanded
    savePreference(storageKey + '_sidebarOpen', expanded)
  }
</script>

<div class="section-heading library-heading">
  <div class="actions"><h1>{title}</h1><span class="muted" role="status">{subtitle}</span></div>
  {@render actions?.()}
</div>
<div class="library">
  {#if mobile}
    <div class="library-mobile">
      <div class="actions">
        {@render mobileSearch?.()}
        <button class="open-filters" data-active={active > 0} aria-label={'Filters and Sort' + count}
          onclick={() => dialog?.showModal()}>Filters{count}</button>
      </div>
    </div>
    <dialog bind:this={dialog} class="filter-sheet" aria-labelledby={label}>
      <header>
        <div><h2 id={label}>Filters &amp; Sort</h2><span class="muted" role="status">{subtitle}</span></div>
        <form method="dialog"><button>Close</button></form>
      </header>
      <div class="control-stack">{@render controls()}</div>
    </dialog>
  {:else}
    <aside class="library-sidebar panel" class:collapsed={!expanded}>
      <div class="section-heading">
        <h2>Filters{count}</h2>
        <button aria-label={expanded ? 'Collapse Filters' : 'Expand Filters' + count} aria-expanded={expanded}
          data-active={!expanded && active > 0} onclick={toggleSidebar}>{expanded ? '−' : active || '+'}</button>
      </div>
      {#if expanded}<div class="control-stack">{@render controls()}</div>{/if}
    </aside>
  {/if}
  <div class="library-results">{@render children()}</div>
</div>
