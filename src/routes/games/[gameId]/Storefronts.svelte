<script lang="ts">
  import { priceText } from '#lib/catalog'
  import type { GameDetails, Storefront } from '#lib/game-service'

  let { game }: { game: GameDetails } = $props()
  const groups = ['PC', 'Console', 'Third-party PC'] as const
  const rows = $derived.by(() => {
    const stores = new Map<string, Storefront & { amount?: string }>()
    for (const store of game.storefronts ?? []) stores.set(store.name, store)
    const steamId = game.matchedAppId ?? game.appid
    if (steamId) {
      stores.set('Steam', {
        name: 'Steam', priority: 0, group: 'PC', url: `https://store.steampowered.com/app/${steamId}`,
        amount: priceText(game.steamOffer ? { ...game, priceOverview: game.steamOffer.price,
          priceObservation: { status: game.steamOffer.status, country: game.steamOffer.country ?? null, checkedAt: game.steamOffer.observedAt ?? '' } } : game),
      })
    }
    const seen = new Set<string>()
    for (const { store, price, expiry } of game.usPrices?.offers ?? []) {
      if (price.currency !== 'USD' || (expiry && Date.parse(expiry) <= Date.now()) || seen.has(store.name)) continue
      seen.add(store.name)
      if (store.name === 'Steam' && game.priceOverview?.currency && game.priceOverview.currency !== price.currency) continue
      if (store.name === 'Steam' && steamId && (game.priceObservation?.status === 'free' ||
        (game.priceObservation?.status === 'priced' && (game.usPrices?.stale ||
          (game.priceOverview?.final ?? Infinity) <= price.final)))) continue
      stores.set(store.name, { ...store, amount: (price.finalFormatted || (price.final / 100).toFixed(2) + ' USD') + (game.usPrices?.stale ? ' · Last known' : '') })
    }
    return [...stores.values()].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name))
  })
</script>

{#if rows.length && (game.storefronts?.length || game.usPrices?.offers.length)}
  <section class="panel">
    <h2>Storefronts</h2>
    <div class="stores">
      {#each groups as group}
        {@const listings = rows.filter(row => row.group === group)}
        {#if listings.length}
          <div>
            <h3>{group === 'PC' ? 'First-Party PC' : group === 'Console' ? 'First-Party Console' : 'Third-Party PC'}</h3>
            {#each listings as store (store.name)}
              <div class="listing">
                {#if store.url}<a href={store.url} target="_blank" rel="noreferrer">{store.name}</a>
                {:else}<span>{store.name}</span>{/if}
                {#if store.amount}<strong>{store.amount}</strong>{/if}
              </div>
            {/each}
          </div>
        {/if}
      {/each}
    </div>
    {#if game.usPrices?.offers.length}
      <small>US prices via <a href="https://isthereanydeal.com/" target="_blank" rel="noreferrer">IsThereAnyDeal</a> and Steam</small>
    {/if}
  </section>
{/if}

<style>
  .stores { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 1.5rem; margin-block: 1rem; }
  .listing { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .75rem; padding-block: .4rem; }
  strong { font-variant-numeric: tabular-nums; }
</style>
