<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import { getPreference, savePreference } from '#lib/preferences'

  let { title, subtitle, storageKey, controls, mobileSearch, children }: {
    title: string; subtitle: string; storageKey: string; controls: Snippet;
    mobileSearch?: Snippet; children: Snippet;
  } = $props()
  const label = $props.id()
  let mobile = $state(false)
  let expanded = $state(true)
  let dialog = $state<HTMLDialogElement>()

  onMount(() => {
    expanded = getPreference(storageKey + '_sidebarOpen', true)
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

<div class="library">
  {#if mobile}
    <div class="library-mobile">
      <h1>{title}</h1><p class="muted">{subtitle}</p>
      {#if mobileSearch}{@render mobileSearch()}{/if}
      <button class="open-filters" aria-label="Filters and sort" onclick={() => dialog?.showModal()}>Filters</button>
    </div>
    <dialog bind:this={dialog} class="filter-sheet" aria-labelledby={label}>
      <header><h2 id={label}>Filters &amp; Sort</h2><form method="dialog"><button>Close</button></form></header>
      <div class="control-stack">{@render controls()}</div>
    </dialog>
  {:else}
    <aside class="library-sidebar panel" class:collapsed={!expanded}>
      <div class="section-heading">
        <h1>{title}</h1>
        <button aria-label={expanded ? 'Collapse filters' : 'Expand filters'} aria-expanded={expanded}
          onclick={toggleSidebar}>{expanded ? '−' : '+'}</button>
      </div>
      <p class="muted">{subtitle}</p>
      {#if expanded}<div class="control-stack">{@render controls()}</div>{/if}
    </aside>
  {/if}
  <div class="library-results">{@render children()}</div>
</div>
