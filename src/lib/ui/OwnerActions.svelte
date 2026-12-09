<script lang="ts">
  import { tick } from 'svelte'
  import { isMenuNavigation, moveMenuFocus } from '#lib/menu-navigation'
  import { copyToClipboard, type UserMapping } from '#lib/services'
  let { steamId, user, name, edit }: {
    steamId: string; user?: UserMapping; name: string; edit?: () => void
  } = $props()
  let open = $state(false)
  let trigger: HTMLButtonElement
  const id = $props.id()
  const actions = $derived([
    ['Steam ID', steamId], ['Discord ID', user?.discordId],
    ['Username', user?.username], ['Nickname', user?.nickname || user?.username],
  ].filter(([, value]) => value))

  function close(event: KeyboardEvent) {
    if (isMenuNavigation(event.key)) {
      event.preventDefault()
      open = true
      void tick().then(() => moveMenuFocus(event, id))
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      open = false
      trigger.focus()
    }
  }
</script>

<div class="owner-actions" onfocusout={event => {
  if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) open = false
}}>
  <button bind:this={trigger} type="button" aria-haspopup="menu" aria-expanded={open}
    aria-label={`Actions for ${name}`} onkeydown={close} onclick={() => { open = !open }}>•••</button>
  {#if open}
    <div {id} role="menu" aria-label={`Actions for ${name}`} class="action-menu">
      {#if edit}
        <button type="button" role="menuitem" onkeydown={close} onclick={() => { open = false; edit?.() }}>Edit Mapping</button>
      {/if}
      {#each actions as [label, value]}
        <button type="button" role="menuitem" onkeydown={close}
          onclick={() => { open = false; trigger.focus(); if (value) void copyToClipboard(value) }}>Copy {label}</button>
      {/each}
      <a role="menuitem" href={`/games?owner=${encodeURIComponent(steamId)}`}
        data-sveltekit-preload-data="tap" onkeydown={close} onclick={() => { open = false }}>Open Games Search</a>
    </div>
  {/if}
</div>
