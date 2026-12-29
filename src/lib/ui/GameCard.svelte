<script lang="ts">
  import { gameHref, priceText, type CatalogCard, type UserMapping } from '#lib/catalog'
  import { formatDateTime } from '#lib/date-utils'
  import { fitHeader, getProxyImageUrl } from '#lib/get-proxy-image'
  import { cardLabel, platforms, steamStore } from '#lib/platforms'
  import { useSession } from '#lib/session.svelte'
  const session = useSession()
  let { game, owners, priority = false }: { game: CatalogCard; owners: Promise<UserMapping[]>; priority?: boolean } = $props()
  const ids = $derived(game.ownedBy?.steamId ?? [])
  const names = $derived(game.manualOwnerNames ?? [])
  const ownerCount = $derived(game.ownerCount)
  const href = $derived(gameHref(game))
  const nativeFree = $derived(game.partyPlay?.freeVersions?.[0])
  const freeVersion = $derived(nativeFree ?? game.partyPlay?.mod?.freeVersions?.[0])
  const sale = $derived(game.priceObservation?.status === 'priced' ? game.priceOverview?.discountPercent ?? 0 : 0)
  const platform = $derived(cardLabel($platforms.entries, game.platformName))
  const nativeStore = $derived(steamStore($platforms.entries, game.matchedAppId ?? game.appid ?? 0))
  let ownerListOpen = $state(false)
  let failed = $state<string>()
</script>

{#snippet content()}
  {#if game.headerImage && game.headerImage !== failed}
    <img class="card-art" onload={event => fitHeader(event.currentTarget)} onerror={() => { failed = game.headerImage ?? undefined }} src={getProxyImageUrl(game.headerImage)} alt=""
      loading={priority ? 'eager' : 'lazy'} fetchpriority={priority ? 'high' : 'auto'} width="460" height="215">
  {:else}
    <div class="card-art blank"><img src="/NerdHubIcon.webp" width="48" height="48" alt=""></div>
  {/if}
  <div class="card-body">
    <h2>{game.name}</h2>
    <p>{game.shortDescription || 'No description available.'}</p>
    {#if platform}<p>{platform}</p>{/if}
    {#if game.matchedAppId}<small>Steam App {game.matchedAppId}</small>{/if}
    {#if game.appid || game.matchedAppId || game.priceStore}<div class="pricing">
      {#if sale > 0}<span class="sale">−{sale}%</span>{#if game.priceOverview?.initialFormatted}<s>{game.priceOverview.initialFormatted}</s>{/if}{/if}
      <strong>{priceText(game)}</strong>
      {#if game.priceStore}<small>{game.priceStore}</small>{:else if game.priceObservation?.status === 'priced' && nativeStore}<small>{nativeStore.name}</small>{/if}
      {#if game.priceExpiry}<small>Ends {formatDateTime(game.priceExpiry)}</small>{/if}
    </div>{/if}
    {#if freeVersion}
      <small class="free-version">{freeVersion.withAds ? 'Free with ads' : 'Free'} on {freeVersion.store}{nativeFree ? '' : ' · Mod required'}</small>
    {/if}
  </div>
{/snippet}

<article class="game-card">
  {#if href}
    <a class="card-link" {href}>{@render content()}</a>
  {:else}
    {@render content()}
  {/if}
  <div class="card-owners">
    {#if ownerCount && session.canReadOwners}
      <details ontoggle={event => { ownerListOpen = event.currentTarget.open }}>
        <summary>{ownerCount} {ownerCount === 1 ? 'Owner' : 'Owners'}</summary>
        {#if ownerListOpen}{#await owners then entries}
          {@const labels = new Map(entries.map(entry => [entry.steamId, entry.nickname || entry.username]))}
          <ul>{#each [...names, ...ids.map(id => labels.get(id) || id)].sort((a, b) => a.localeCompare(b)) as name}
            <li>{name}</li>
          {/each}</ul>
        {/await}{/if}
      </details>
    {:else}<span>{ownerCount} {ownerCount === 1 ? 'Owner' : 'Owners'}</span>{/if}
  </div>
</article>

<style>
  .free-version { color: var(--accent); margin-top: .3rem; }
  .card-body:not(:has(.pricing)) .free-version { margin-top: auto; }
</style>
