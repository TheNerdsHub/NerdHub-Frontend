<script lang="ts">
  import { tick } from 'svelte'
  import { isMenuNavigation, moveMenuFocus } from '#lib/menu-navigation'
  import { copyToClipboard } from '#lib/services'
  import type { AccountMapping } from '#lib/game-service'
  let { steamId, user, name, edit }: {
    steamId: string | null; user?: AccountMapping; name: string; edit?: () => void
  } = $props()
  let open = $state(false)
  let trigger: HTMLButtonElement
  let message = $state('')
  let fallback = $state('')

  async function copy(label: string, value: string) {
    open = false
    trigger.focus()
    const copied = await copyToClipboard(value)
    message = copied ? `${label} copied` : 'Select and copy the value below.'
    fallback = copied ? '' : value
  }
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
          onclick={() => { if (label && value) void copy(label, value) }}>Copy {label}</button>
      {/each}
      {#if steamId}
        <a role="menuitem" href={`/games?owner=${encodeURIComponent(user?.primarySteamId || steamId)}`}
          data-sveltekit-preload-data="tap" onkeydown={close} onclick={() => { open = false }}>Open Games Search</a>
      {/if}
    </div>
  {/if}
  {#if message}<small role="status">{message}</small>{/if}
  {#if fallback}<input aria-label="Copy Manually" readonly value={fallback} onfocus={event => event.currentTarget.select()}>{/if}
</div>
