<script lang="ts">
  import { tick, type Snippet } from 'svelte'
  import { isMenuNavigation, moveMenuFocus } from '#lib/menu-navigation'
  let { label, options, selected, change, searchLabel, hint, icon }: {
    label: string
    searchLabel?: string
    hint?: string
    icon?: Snippet<[string]>
    options: { value: string; label: string; section?: string }[]
    selected: string[]
    change: (value: string[]) => void
  } = $props()
  let open = $state(false)
  let search = $state('')
  let trigger: HTMLButtonElement
  let searchInput = $state<HTMLInputElement>()
  const id = $props.id()
  const name = $derived(label.replace(/^All /, ''))
  const searchName = $derived(searchLabel ?? 'Search ' + name)
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const term = $derived(normalize(search.trim()))
  const matches = $derived(term ? options.filter(option => normalize(option.label).includes(term)) : options)

  function toggle(value: string) {
    change(selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value])
  }
  function close(restoreFocus = false) {
    open = false
    search = ''
    if (restoreFocus) trigger.focus()
  }
  function menuKeys(event: KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close(true)
    } else if (isMenuNavigation(event.key)) {
      event.preventDefault()
      open = true
      void tick().then(() => moveMenuFocus(event, id))
    }
  }
</script>

<div class="facet" onfocusout={event => {
  if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close()
}}>
  <button bind:this={trigger} type="button" aria-haspopup="menu" data-active={selected.length > 0} aria-expanded={open} aria-controls={id}
    onkeydown={menuKeys} onclick={() => {
      if (open) close()
      else {
        open = true
        void tick().then(() => searchInput?.focus())
      }
    }}>{selected.length ? `${name} (${selected.length})` : label}</button>
  {#if open}
    <div class="facet-panel">
      {#if hint}<small id={id + '-hint'}>{hint}</small>{/if}
      <input bind:this={searchInput} type="search" bind:value={search} aria-label={searchName}
        aria-describedby={hint ? id + '-hint' : undefined} placeholder={searchName + '...'} onkeydown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Escape') menuKeys(event)
        }}>
      {#if matches.length || selected.length}
        <div id={id} class="facet-options" aria-label={label} role="menu">
          {#each matches as option, index (option.value)}
            {#if option.section && matches[index - 1]?.section !== option.section}
              <strong class="meta" id={id + '-' + option.section}>{option.section}</strong>
            {/if}
            <button type="button" role="menuitemcheckbox" aria-checked={selected.includes(option.value)}
              aria-describedby={option.section ? id + '-' + option.section : undefined}
              onclick={() => toggle(option.value)} onkeydown={menuKeys}>
              {@render icon?.(option.label)} {option.label}
            </button>
          {/each}
          {#if selected.length}
            <button type="button" role="menuitem" onclick={() => { change([]); searchInput?.focus() }} onkeydown={menuKeys}>Clear All</button>
          {/if}
        </div>
      {/if}
      {#if !matches.length}<span class="muted" role="status">{options.length ? 'No matching options.' : 'No filters available.'}</span>{/if}
    </div>
  {/if}
</div>

<style>
  .facet-panel { display: grid; gap: .35rem; margin-block-start: .35rem; min-width: 0; }
  .facet-panel input { width: 100%; }
  .facet-options strong { padding: .35rem .4rem .15rem; color: var(--muted); }
</style>
