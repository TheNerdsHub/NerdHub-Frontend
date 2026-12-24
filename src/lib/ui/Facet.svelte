<script lang="ts">
  import { tick } from 'svelte'
  import { isMenuNavigation, moveMenuFocus } from '#lib/menu-navigation'
  let { label, options, selected, change }: {
    label: string
    options: { value: string; label: string }[]
    selected: string[]
    change: (value: string[]) => void
  } = $props()
  let open = $state(false)
  let trigger: HTMLButtonElement
  const id = $props.id()
  function toggle(value: string) {
    change(selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value])
  }
  function escape(event: KeyboardEvent) {
    if (isMenuNavigation(event.key)) {
      event.preventDefault()
      open = true
      void tick().then(() => moveMenuFocus(event, id))
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      open = false
      trigger.focus()
    }
  }
</script>

<div class="facet" onfocusout={event => {
  if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) open = false
}}>
  <button bind:this={trigger} type="button" aria-haspopup="menu" data-active={selected.length > 0} aria-expanded={open} aria-controls={id} onkeydown={escape}
    onclick={() => { open = !open }}>{selected.length ? `${label.replace(/^All /, '')} (${selected.length})` : label}</button>
  {#if open}
    <div id={id} class="facet-options" aria-label={label} role="menu">
      {#each options as option (option.value)}
        <button type="button" role="menuitemcheckbox" aria-checked={selected.includes(option.value)}
          onclick={() => toggle(option.value)} onkeydown={escape}>{option.label}</button>
      {/each}
      {#if selected.length}<button type="button" role="menuitem" onclick={() => change([])} onkeydown={escape}>Clear All</button>{/if}
      {#if !options.length}<span class="muted">No filters available</span>{/if}
    </div>
  {/if}
</div>
