<script lang="ts">
  import { formatDateTime } from '#lib/date-utils'
  import type { GameDetails } from '#lib/game-service'

  let { game }: { game: GameDetails } = $props()
  // The server resolves the selected edition, region, aliases, order and offer status.
  const groups = $derived(Map.groupBy(game.listings ?? [], row => row.store.group))
  const usPrices = $derived(game.usPrices?.offers.length && game.listings?.some(({ offer }) =>
    offer?.country === 'us' && offer.price?.currency === 'USD'))
</script>

{#if groups.size}
  <section class="panel" id="storefronts" aria-labelledby="storefronts-heading">
    <h2 id="storefronts-heading">Storefronts</h2>
    <div class="stores">
      {#each [...groups] as [group, listings] (group)}
        <div>
          {#if group}<h3>{group}</h3>{/if}
          {#each listings as { store, offer }}
            <div class="listing">
              <div class="section-heading">
                {#if store.url}<a href={store.url} target="_blank" rel="noreferrer">{store.name}</a>
                {:else}<span>{store.name}</span>{/if}
                {#if !offer}<small>Link only</small>
                {:else if offer.status === 'free'}<strong>Free</strong>
                {:else if offer.status === 'failed'}<small>Price check failed</small>
                {:else if offer.status === 'expired'}<small>Expired</small>
                {:else if offer.price}
                  <strong>
                    {offer.price.finalFormatted || (offer.price.final / 100).toFixed(2) + ' ' + offer.price.currency}
                    {#if offer.status === 'stale'} · Last known
                    {:else if !offer.current} · Unverified
                    {:else if offer.price.discountPercent} · {offer.price.discountPercent}% off{/if}
                  </strong>
                {:else}<small>Unavailable</small>{/if}
              </div>
              {#if offer?.observedAt || offer?.expiry}
                <small class="offer-times">
                  {#if offer.observedAt}<time datetime={offer.observedAt}>Observed {formatDateTime(offer.observedAt)}</time>{/if}
                  {#if offer.expiry}
                    <time datetime={offer.expiry}>{offer.status === 'expired' ? 'Ended' : 'Ends'} {formatDateTime(offer.expiry)}</time>
                  {/if}
                </small>
              {/if}
            </div>
          {/each}
        </div>
      {/each}
    </div>
    {#if usPrices}
      <small>US prices via <a href="https://isthereanydeal.com/" target="_blank" rel="noreferrer">IsThereAnyDeal</a> and Steam</small>
    {/if}
  </section>
{/if}

<style>
  .stores { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 1.5rem; margin-block: 1rem; }
  .listing { padding-block: .55rem; overflow-wrap: anywhere; }
  .listing + .listing { border-block-start: 1px solid var(--line); }
  small { color: var(--muted); }
  strong { font-variant-numeric: tabular-nums; }
</style>
