<script lang="ts">
  import { priceText, type GameDetails, type UserMapping } from '#lib/catalog'
  import { getProxyImageUrl } from '#lib/services'
  let { game, owners }: { game: GameDetails; owners: Promise<UserMapping[]> } = $props()
  const ids = $derived(game.ownedBy?.steamId ?? [])
  const sale = $derived(game.priceObservation?.status === 'priced' ? game.priceOverview?.discountPercent ?? 0 : 0)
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
    <div class="pricing">
      {#if sale > 0}<span class="sale">−{sale}%</span>{#if game.priceOverview?.initialFormatted}<s>{game.priceOverview.initialFormatted}</s>{/if}{/if}
      <strong>{priceText(game)}</strong>
    </div>
  </div>
{/snippet}

<article class="game-card">
  {#if game.appid}
    <a class="card-link" href={`/games/${game.appid}`}>{@render content()}</a>
  {:else}
    {@render content()}
  {/if}
  <div class="card-owners">
    {#if ids.length}
      <details ontoggle={event => { ownerListOpen = event.currentTarget.open }}>
        <summary>{ids.length} {ids.length === 1 ? 'owner' : 'owners'}</summary>
        {#if ownerListOpen}{#await owners then entries}
          {@const names = new Map(entries.map(entry => [entry.steamId, entry.nickname || entry.username]))}
          <ul>{#each ids.map(id => names.get(id) || id).sort((a, b) => a.localeCompare(b)) as name}
            <li>{name}</li>
          {/each}</ul>
        {/await}{/if}
      </details>
    {:else}<span>0 owners</span>{/if}
  </div>
</article>
