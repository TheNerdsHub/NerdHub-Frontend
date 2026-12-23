<script lang="ts">
  import { priceText, type GameDetails, type UserMapping } from '#lib/catalog'
  import { gameHref } from '#lib/game-service'
  import { getProxyImageUrl } from '#lib/services'
  let { game, owners }: { game: GameDetails; owners: Promise<UserMapping[]> } = $props()
  const ids = $derived(game.ownedBy?.steamId ?? [])
  const names = $derived(game.manualOwnerNames ?? [])
  const ownerCount = $derived(ids.length + names.length)
  const href = $derived(gameHref(game))
  const sale = $derived(game.priceObservation?.status === 'priced' ? game.priceOverview?.discountPercent ?? 0 : 0)
  const platformAndSource = $derived([game.platformName, game.librarySource].filter(Boolean).join(' · '))
  let ownerListOpen = $state(false)
</script>

{#snippet content()}
  {#if game.headerImage}
    <img class="card-art" src={getProxyImageUrl(game.headerImage)} alt="" loading="lazy" width="460" height="215">
  {:else}
    <div class="card-art blank"></div>
  {/if}
  <div class="card-body">
    <h2>{game.name}</h2>
    <p>{game.shortDescription || 'No description available.'}</p>
    {#if platformAndSource}<p>{platformAndSource}</p>{/if}
    {#if game.appid || game.priceStore}<div class="pricing">
      {#if sale > 0}<span class="sale">−{sale}%</span>{#if game.priceOverview?.initialFormatted}<s>{game.priceOverview.initialFormatted}</s>{/if}{/if}
      <strong>{priceText(game)}</strong>
      {#if game.priceStore}<small>{game.priceStore}</small>{:else if game.priceObservation?.status === 'priced'}<small>Steam</small>{/if}
    </div>{/if}
  </div>
{/snippet}

<article class="game-card">
  {#if href}
    <a class="card-link" {href}>{@render content()}</a>
  {:else}
    {@render content()}
  {/if}
  <div class="card-owners">
    {#if ownerCount}
      <details ontoggle={event => { ownerListOpen = event.currentTarget.open }}>
        <summary>{ownerCount} {ownerCount === 1 ? 'owner' : 'owners'}</summary>
        {#if ownerListOpen}{#await owners then entries}
          {@const labels = new Map(entries.map(entry => [entry.steamId, entry.nickname || entry.username]))}
          <ul>{#each [...names, ...ids.map(id => labels.get(id) || id)].sort((a, b) => a.localeCompare(b)) as name}
            <li>{name}</li>
          {/each}</ul>
        {/await}{/if}
      </details>
    {:else}<span>0 owners</span>{/if}
  </div>
</article>
