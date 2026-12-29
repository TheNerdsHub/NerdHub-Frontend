<script lang="ts">
  import type { GameDetails } from '#lib/game-service'
  import { availabilityIcon, cardLabel, platforms } from '#lib/platforms'
  import PlatformIcon from './PlatformIcon.svelte'

  let { game, variant = 'hero' }: {
    game: Pick<GameDetails, 'availability'> & { platformName?: string | null }
    variant?: 'card' | 'hero' | 'edition'
  } = $props()

  const compact = $derived(variant === 'card')
  // The server resolves editions and store aliases. Only use the old edition
  // label while talking to a server that doesn't supply availability yet.
  const groups = $derived(game.availability?.platforms ?? (game.platformName ? [cardLabel($platforms.entries, game.platformName)] : []))
  const stores = $derived(game.availability?.stores ?? [])
  const badges = $derived(groups.map(name => ({ name, icon: availabilityIcon($platforms.entries, name) })))
  const shown = $derived.by(() => {
    if (!compact) return badges
    const icons = badges.filter(badge => badge.icon)
    if (!icons.length) return badges.slice(0, 1)
    // Leave room for the overflow count if some names won't fit as icons.
    return icons.length === badges.length && icons.length <= 5 ? icons : icons.slice(0, 3)
  })
  const more = $derived(badges.length === shown.length ? [] :
    badges.filter(badge => !shown.includes(badge)).map(badge => badge.name))
</script>

{#if groups.length || stores.length}
  <div class="availability" class:compact class:edition={variant === 'edition'}>
    {#if groups.length}
      <div class="platforms">
        <span class:visually-hidden={compact}>Available on</span>
        {#each shown as { name, icon }}
          <span class="platform" title={name}>
            {#if icon}<PlatformIcon {icon} />{/if}
            <span class:visually-hidden={compact && !!icon && groups.length > 1}>{name}</span>
          </span>
        {/each}
        {#if more.length}
          <span class="more" title={more.join(', ')}>
            <span aria-hidden="true">+{more.length}</span>
            <span class="visually-hidden">{more.join(', ')}</span>
          </span>
        {/if}
      </div>
    {/if}
    {#if stores.length}
      {#if variant === 'edition'}
        <span>From {stores.join(', ')}</span>
      {:else}
        <span class="stores" title={stores.join(', ')}>{stores.length} {stores.length === 1 ? 'store' : 'stores'}</span>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .availability, .compact .platforms, .platform { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem .85rem; }
  .availability { color: var(--muted); font-size: var(--text-small); margin-bottom: .65rem; }
  .edition { margin: .25rem 0 0; }
  .platforms { display: contents; min-width: 0; }
  .platform { color: var(--ink); gap: .35rem; overflow-wrap: anywhere; max-width: 100%; }
  .platform :global(svg) { font-size: var(--text-subtitle); flex-shrink: 0; }
  .stores, .more { white-space: nowrap; }
  .compact, .compact .platforms { gap: .45rem; }
  .compact { justify-content: space-between; margin-bottom: 0; }
  .compact .platforms, .compact .platform { flex-wrap: nowrap; }
  .compact .platform { color: inherit; min-width: 0; }
  .compact .platform span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .compact .platform :global(svg) { font-size: var(--text-body); }
  .more { border-radius: .3rem; padding-inline: .25rem; background: var(--nav); }
  @container (max-width: 10.75rem) {
    .compact, .compact .platforms { gap: .2rem; }
    .compact .platform :global(svg) { font-size: .9375rem; }
  }
</style>
